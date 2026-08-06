from flask import Flask, render_template, request
import csv
import os
import random

app = Flask(__name__)


@app.route("/")
def home():
    return render_template("index.html")


@app.route("/timer")
def timer():
    return render_template("timer.html")


@app.route("/onerm", methods=["GET", "POST"])
def onerm():

    result = None

    if request.method == "POST":
        weight = float(request.form["weight"])
        reps = int(request.form["reps"])

        result = round(weight * (1 + reps / 30), 1)

    return render_template("onerm.html", result=result)


@app.route("/record", methods=["GET", "POST"])
def record():

    if request.method == "POST":

        exercise = request.form["exercise"]
        weight = request.form["weight"]
        reps = request.form["reps"]

        with open("data/workout.csv", "a", newline="", encoding="utf-8") as file:
            writer = csv.writer(file)
            writer.writerow([exercise, weight, reps])

    records = []

    if os.path.exists("data/workout.csv"):
        with open("data/workout.csv", "r", encoding="utf-8") as file:
            reader = csv.reader(file)
            records = list(reader)

    return render_template("record.html", records=records)
@app.route("/coach", methods=["GET", "POST"])
def coach():

    result = None

    if request.method == "POST":

        exercise = request.form["exercise"]

        weight = float(request.form["weight"])

        reps = int(request.form["reps"])

        onerm = round(weight * (1 + reps / 30), 1)

        if reps <= 5:

            result = f"""
운동 : {exercise}

예상 1RM : {onerm}kg

🤖 AI 추천

다음 운동은

{weight+2.5}kg × {reps}

도전해보세요.
"""

        elif reps <= 10:

            result = f"""
운동 : {exercise}

예상 1RM : {onerm}kg

🤖 AI 추천

다음 운동은

{weight}kg × {reps+2}

추천합니다.
"""

        else:

            result = f"""
운동 : {exercise}

예상 1RM : {onerm}kg

🤖 AI 추천

무게를 조금 올려

{weight+2.5}kg × 8회

도전해보세요.
"""

    return render_template("coach.html", result=result)
if __name__ == "__main__":
    app.run(debug=True)