// 스쿼트 자세 분석 (브라우저 실행판)
//
// 원래는 로컬 파이썬 스크립트(cv.py)로, 웹캠을 OpenCV로 직접 읽고
// mediapipe(python)로 포즈를 추정하던 코드였습니다. 서버(Render)에는 카메라가 없고
// cv2.imshow 같은 GUI도 못 띄우기 때문에, 같은 로직을 브라우저에서 그대로 돌아가도록
// MediaPipe Tasks Vision(JS)로 옮겼습니다. 카메라 영상은 이 브라우저 밖으로 나가지 않습니다.
//
// 각도 계산/반복 판정/피드백 문구는 cv.py의 calculate_angle / run_set / analyze_set 로직과 동일합니다.

import { PoseLandmarker, FilesetResolver } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1";

const MODEL_URL =
    "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task";
const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1/wasm";

// cv.py와 동일한 랜드마크 인덱스/임계값
const LEFT_HIP = 23, LEFT_KNEE = 25, LEFT_ANKLE = 27;
const STANDING_THRESH = 150;
const BOTTOM_THRESH = 120;
const FEEDBACK_WAIT_SECONDS = 6;

const videoEl = document.getElementById("cam");
const canvasEl = document.getElementById("overlay");
const ctx = canvasEl.getContext("2d");

let landmarker = null;
let stream = null;
let running = false;
let animationId = null;
let lastVideoTime = -1;

let numSets = 3;
let currentSetIndex = 0;
let allSetsReps = [];

let reps = [];
let state = "standing";
let repCount = 0;
let currentMinAngle = 999;
let repStartTime = 0;
let countdownTimer = null;

function calculateAngle(a, b, c) {
    const radians = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(a[1] - b[1], a[0] - b[0]);
    let angle = Math.abs((radians * 180.0) / Math.PI);
    if (angle > 180.0) angle = 360 - angle;
    return angle;
}

function mean(arr) {
    return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function std(arr) {
    const m = mean(arr);
    return Math.sqrt(mean(arr.map((v) => (v - m) ** 2)));
}

// cv.py의 analyze_set()과 동일한 로직
function analyzeSet(repsArr) {
    if (repsArr.length === 0) {
        return ["반복이 감지되지 않았어요. 카메라 각도를 확인해주세요."];
    }

    const depths = repsArr.map((r) => r.depth);
    const durations = repsArr.map((r) => r.duration_sec);
    const avgDepth = mean(depths);
    const depthStd = std(depths);
    const avgDuration = mean(durations);

    const feedback = [];

    if (avgDepth > 100) {
        feedback.push("무릎이 덜 굽혀졌어요. 허벅지가 바닥과 평행이 되도록 더 깊이 앉아보세요.");
    }
    if (depthStd > 10) {
        feedback.push("반복마다 깊이가 들쭉날쭉해요. 매 회 같은 깊이로 앉는 연습을 해보세요.");
    }
    if (avgDuration < 1.0) {
        feedback.push("속도가 빨라요. 내려갈 때 2~3초, 올라올 때 1~2초로 천천히 해보세요.");
    }
    if (durations.length >= 3) {
        const half = Math.floor(durations.length / 2);
        const firstHalf = mean(durations.slice(0, half));
        const secondHalf = mean(durations.slice(half));
        if (secondHalf > firstHalf * 1.3) {
            feedback.push("세트 후반부로 갈수록 느려졌어요. 페이스 조절이 필요할 수 있어요.");
        }
    }
    if (feedback.length === 0) {
        feedback.push("좋아요! 깊이와 속도가 안정적이었어요.");
    }

    return feedback;
}

async function initLandmarker() {
    const vision = await FilesetResolver.forVisionTasks(WASM_URL);
    landmarker = await PoseLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
        runningMode: "VIDEO",
        numPoses: 1,
    });
}

async function setupCamera() {
    stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480 },
        audio: false,
    });
    videoEl.srcObject = stream;
    await videoEl.play();
    await new Promise((resolve) => {
        if (videoEl.readyState >= 2) return resolve();
        videoEl.onloadedmetadata = () => resolve();
    });
    canvasEl.width = videoEl.videoWidth || 640;
    canvasEl.height = videoEl.videoHeight || 480;
}

function stopCamera() {
    if (stream) {
        stream.getTracks().forEach((t) => t.stop());
        stream = null;
    }
}

function showPanel(name) {
    for (const id of ["setup-panel", "running-panel", "feedback-panel", "summary-panel"]) {
        document.getElementById(id).style.display = id === name ? "" : "none";
    }
}

function renderLoop() {
    if (!running) return;
    if (videoEl.currentTime !== lastVideoTime) {
        lastVideoTime = videoEl.currentTime;
        processFrame();
    }
    animationId = requestAnimationFrame(renderLoop);
}

function processFrame() {
    const w = canvasEl.width;
    const h = canvasEl.height;

    // cv.py는 cv2.flip으로 좌우 반전한 프레임을 그대로 분석/표시했습니다.
    // 여기서도 반전된 프레임을 캔버스에 그리고, 그 캔버스를 그대로 포즈 인식 입력으로 씁니다.
    ctx.save();
    ctx.scale(-1, 1);
    ctx.drawImage(videoEl, -w, 0, w, h);
    ctx.restore();

    const result = landmarker.detectForVideo(canvasEl, performance.now());

    if (result.landmarks && result.landmarks.length > 0) {
        const lm = result.landmarks[0];
        const hip = [lm[LEFT_HIP].x, lm[LEFT_HIP].y];
        const knee = [lm[LEFT_KNEE].x, lm[LEFT_KNEE].y];
        const ankle = [lm[LEFT_ANKLE].x, lm[LEFT_ANKLE].y];
        const angle = calculateAngle(hip, knee, ankle);
        const now = performance.now() / 1000;

        // cv.py run_set()의 상태 머신과 동일
        if (state === "standing" && angle < BOTTOM_THRESH) {
            state = "descending";
            repStartTime = now;
            currentMinAngle = angle;
        } else if (state === "descending") {
            currentMinAngle = Math.min(currentMinAngle, angle);
            if (angle > currentMinAngle + 10) state = "ascending";
        } else if (state === "ascending" && angle > STANDING_THRESH) {
            const durationSec = now - repStartTime;
            if (durationSec > 0.8 && currentMinAngle < 130) {
                repCount++;
                reps.push({ rep: repCount, depth: currentMinAngle, duration_sec: durationSec });
            }
            state = "standing";
        }

        for (const p of lm) {
            ctx.beginPath();
            ctx.arc(p.x * w, p.y * h, 4, 0, 2 * Math.PI);
            ctx.fillStyle = "rgb(245,117,66)";
            ctx.fill();
        }

        ctx.fillStyle = "white";
        ctx.font = "20px Arial";
        ctx.fillText(String(Math.trunc(angle)), knee[0] * w, knee[1] * h);
    }

    ctx.fillStyle = "rgb(0,255,0)";
    ctx.font = "bold 26px Arial";
    ctx.fillText(`Reps: ${repCount}`, 20, 36);
}

function startSet() {
    currentSetIndex++;
    reps = [];
    state = "standing";
    repCount = 0;
    currentMinAngle = 999;
    document.getElementById("set-label").textContent = `세트 ${currentSetIndex} / ${numSets}`;
    showPanel("running-panel");
    running = true;
    lastVideoTime = -1;
    animationId = requestAnimationFrame(renderLoop);
}

function endSet() {
    if (!running) return;
    running = false;
    cancelAnimationFrame(animationId);
    allSetsReps.push(reps);
    const feedback = analyzeSet(reps);
    showFeedback(feedback, reps.length);
}

function showFeedback(feedbackLines, repsInSet) {
    showPanel("feedback-panel");

    document.getElementById("feedback-title").textContent =
        `세트 ${currentSetIndex} 완료! (총 ${repsInSet}회)`;

    const list = document.getElementById("feedback-lines");
    list.innerHTML = "";
    feedbackLines.forEach((line) => {
        const li = document.createElement("li");
        li.textContent = line;
        list.appendChild(li);
    });

    const nextBtn = document.getElementById("next-set-btn");
    const countdownEl = document.getElementById("countdown");

    if (currentSetIndex >= numSets) {
        countdownEl.textContent = "";
        nextBtn.textContent = "결과 보기";
        nextBtn.onclick = () => {
            stopCamera();
            showSummary();
        };
        return;
    }

    nextBtn.textContent = "다음 세트 바로 시작 (건너뛰기)";
    nextBtn.onclick = () => {
        clearCountdown();
        startSet();
    };
    startCountdown(FEEDBACK_WAIT_SECONDS, countdownEl, startSet);
}

function startCountdown(seconds, el, onDone) {
    let remaining = seconds;
    el.textContent = `다음 세트까지 ${remaining}초`;
    countdownTimer = setInterval(() => {
        remaining--;
        if (remaining <= 0) {
            clearCountdown();
            onDone();
            return;
        }
        el.textContent = `다음 세트까지 ${remaining}초`;
    }, 1000);
}

function clearCountdown() {
    if (countdownTimer) clearInterval(countdownTimer);
    countdownTimer = null;
}

function stopSessionEarly() {
    if (!running) return;
    running = false;
    cancelAnimationFrame(animationId);
    // cv.py에서 'q'를 누르면 진행 중이던 세트는 저장하지 않고 바로 종료했던 것과 동일하게,
    // 지금 세트의 기록은 버리고 이미 끝낸 세트들만으로 요약을 보여줍니다.
    stopCamera();
    showSummary();
}

function showSummary() {
    clearCountdown();
    showPanel("summary-panel");
    const body = document.getElementById("summary-body");
    body.innerHTML = "";
    allSetsReps.forEach((repsArr, i) => {
        const total = repsArr.length;
        const avgDepth = total > 0 ? mean(repsArr.map((r) => r.depth)) : 0;
        const row = document.createElement("tr");
        row.innerHTML = `<td>세트 ${i + 1}</td><td>${total}회</td><td>${avgDepth.toFixed(1)}도</td>`;
        body.appendChild(row);
    });
}

async function onStartClick() {
    const btn = document.getElementById("start-btn");
    btn.disabled = true;
    btn.textContent = "불러오는 중...";
    try {
        if (!landmarker) await initLandmarker();
        await setupCamera();
        numSets = parseInt(document.getElementById("sets-input").value, 10) || 1;
        currentSetIndex = 0;
        allSetsReps = [];
        startSet();
    } catch (err) {
        alert("카메라 또는 자세 인식 모델을 불러오지 못했어요: " + err.message);
        btn.disabled = false;
        btn.textContent = "▶ 시작";
    }
}

document.getElementById("start-btn").addEventListener("click", onStartClick);
document.getElementById("end-set-btn").addEventListener("click", endSet);
document.getElementById("stop-btn").addEventListener("click", stopSessionEarly);
