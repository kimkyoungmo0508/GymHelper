let timer = null;

let workTime = 0;
let restTime = 0;
let totalSets = 0;

let currentTime = 0;
let totalTime = 0;

let currentSet = 1;

let isWorkout = true;

let paused = false;

function startTimer(){

    clearInterval(timer);

    workTime = parseInt(document.getElementById("work").value);

    restTime = parseInt(document.getElementById("rest").value);

    totalSets = parseInt(document.getElementById("sets").value);

    currentSet = 1;

    isWorkout = true;

    currentTime = workTime;

    totalTime = workTime;

    paused = false;

    updateScreen();

    timer = setInterval(runTimer,1000);

}

function runTimer(){

    if(paused) return;

    currentTime--;

    updateProgress();

    updateTime();

    if(currentTime<=0){

        if(isWorkout){

            isWorkout=false;

            currentTime=restTime;

            totalTime=restTime;

        }

        else{

            currentSet++;

            if(currentSet>totalSets){

                clearInterval(timer);

                document.getElementById("state").innerHTML="🎉 운동 종료!";

                document.getElementById("time").innerHTML="수고하셨습니다!";

                document.getElementById("progress-bar").style.width="0%";

                alert("운동이 끝났습니다!");

                return;

            }

            isWorkout=true;

            currentTime=workTime;

            totalTime=workTime;

        }

        updateScreen();

    }

}

function updateScreen(){

    document.getElementById("state").innerHTML=

    isWorkout ? "💪 운동중" : "😴 휴식중";

    document.getElementById("setInfo").innerHTML=

    "세트 "+currentSet+" / "+totalSets;

    updateTime();

    updateProgress();

}

function updateTime(){

    let m=Math.floor(currentTime/60);

    let s=currentTime%60;

    m=String(m).padStart(2,"0");

    s=String(s).padStart(2,"0");

    document.getElementById("time").innerHTML=

    m+":"+s;

}

function updateProgress(){

    let percent=(currentTime/totalTime)*100;

    document.getElementById("progress-bar").style.width=

    percent+"%";

}

function pauseTimer(){

    paused=!paused;

    if(paused)

        document.getElementById("state").innerHTML+=" ⏸";

}

function resetTimer(){

    clearInterval(timer);

    document.getElementById("state").innerHTML="대기중";

    document.getElementById("time").innerHTML="00:00";

    document.getElementById("setInfo").innerHTML="세트 0 / 0";

    document.getElementById("progress-bar").style.width="100%";

}