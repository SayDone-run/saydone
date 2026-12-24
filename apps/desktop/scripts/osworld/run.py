# Measures SayDone on OSWorld, the public test of computer agents (github.com/xlang-ai/OSWorld, Apache 2.0).
# The test starts a fresh Ubuntu computer for every task, this script puts SayDone into it, says the task
# to SayDone in words, and the test's own checker decides whether the task was really done.
# Run from the root of an OSWorld checkout. The person's key comes from the environment and is never printed or stored.
import json
import os
import re
import sys
import time
import traceback

import requests

from desktop_env.providers.docker import provider as docker_provider

# SayDone, the task's programs and a browser run together in the test computer: it gets 8 GB instead of the test's 4.
_plain_init = docker_provider.DockerProvider.__init__


def _roomy_init(self, region):
    _plain_init(self, region)
    self.environment["RAM_SIZE"] = os.environ.get("OSW_RAM", "8G")


docker_provider.DockerProvider.__init__ = _roomy_init

from desktop_env.desktop_env import DesktopEnv  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.environ["OSW_OUT"]
APP = os.environ["OSW_APP_TGZ"]
APP_BIN = os.environ["OSW_APP_BIN"]
KEY = os.environ.get("GEMINI_API_KEY", "")
MODEL = os.environ.get("OSW_MODEL", "gemini-3.1-flash-lite")
SECONDS = int(os.environ.get("OSW_TASK_SECONDS", "420"))
if not KEY:
    sys.exit("The GEMINI_API_KEY secret is empty or missing.")
os.makedirs(OUT, exist_ok=True)

NEEDS = "xdotool xinput wmctrl xclip python3-gi gir1.2-atspi-2.0 poppler-utils libnotify-bin espeak-ng"
# The person's AI did not answer at all (free limit spent, service overloaded): such a task says nothing about SayDone.
NO_AI = re.compile(r"rate limit|HTTP 429|HTTP 503|temporarily overloaded|temporarily unavailable|Provider offline", re.I)
GAVE_UP = re.compile(r"\b(can(?:no|')t|cannot|unable|not possible|impossible|not able|couldn't|could not|is not supported|does not exist)\b", re.I)


def clean(text):
    return str(text).replace(KEY, "***")


def pick_tasks():
    with open(os.environ.get("OSW_TASKS", "evaluation_examples/test_small.json")) as f:
        by_app = json.load(f)
    tasks = [(app, tid) for app, ids in by_app.items() for tid in ids]
    only = [x for x in os.environ.get("OSW_ONLY", "").split(",") if x]
    if only:
        tasks = [t for t in tasks if t[1] in only or t[0] in only]
    part, parts = (int(x) for x in os.environ.get("OSW_SHARD", "0/1").split("/"))
    tasks = tasks[part::parts]
    limit = int(os.environ.get("OSW_LIMIT", "0"))
    return tasks[:limit] if limit else tasks


class Guest:
    """The test computer, reached through the test's own small server inside it."""

    def __init__(self, env):
        self.env = env
        self.http = env.controller.http_server

    def sh(self, command, timeout=150):
        res = requests.post(self.http + "/setup/execute", json={"command": command, "shell": True}, timeout=timeout)
        return res.json() if res.headers.get("content-type", "").startswith("application/json") else {"status": "error", "message": res.text[:200]}

    def launch(self, command):
        requests.post(self.http + "/setup/launch", json={"command": command, "shell": True}, timeout=60)

    def put(self, path, target):
        with open(path, "rb") as f:
            res = requests.post(self.http + "/setup/upload", data={"file_path": target}, files={"file_data": f}, timeout=600)
        if res.status_code != 200:
            raise RuntimeError("upload failed: " + res.text[:200])

    def put_text(self, text, target):
        res = requests.post(self.http + "/setup/upload", data={"file_path": target}, files={"file_data": ("f", text.encode())}, timeout=60)
        if res.status_code != 200:
            raise RuntimeError("upload failed: " + res.text[:200])

    def read_json(self, path):
        data = self.env.controller.get_file(path)
        if not data:
            return None
        try:
            return json.loads(data.decode())
        except Exception:
            return None

    def wait_json(self, path, seconds):
        until = time.time() + seconds
        while time.time() < until:
            got = self.read_json(path)
            if got is not None:
                return got
            time.sleep(4)
        return None


def start_saydone(guest):
    """Puts SayDone into the fresh computer, starts it and gives it the key."""
    notes = {}
    guest.sh("rm -rf /tmp/sd && mkdir -p /tmp/sd")
    guest.put(APP, "/tmp/sd/app.tgz")
    unpacked = guest.sh("cd /tmp/sd && tar -xzf app.tgz && rm app.tgz && ls linux-unpacked | wc -l")
    notes["unpacked"] = clean(unpacked.get("output", "")).strip()[:40]
    # SayDone's Linux package asks the system for these programs (its "recommends" list), and apt puts them in
    # when the package is installed. The test computer gets the same ones, as after an ordinary install.
    began = time.time()
    get = f"DEBIAN_FRONTEND=noninteractive apt-get -o DPkg::Lock::Timeout=120 install -y -q {NEEDS}"
    guest.launch(
        f"(echo '{guest.env.client_password}' | sudo -S -p '' bash -c \"{get} || (apt-get update -q; {get})\") > /tmp/sd/apt.log 2>&1; "
        "echo '{\"ok\":true}' > /tmp/sd/apt.json"
    )
    guest.wait_json("/tmp/sd/apt.json", 420)
    notes["aptSeconds"] = round(time.time() - began, 1)
    tools = guest.sh("for t in xdotool xinput wmctrl xclip xprop pdftoppm espeak-ng notify-send google-chrome soffice; do command -v $t >/dev/null && echo -n \"$t \" || echo -n \"NO-$t \"; done")
    notes["tools"] = tools.get("output", "").strip()
    if "NO-xdotool" in notes["tools"]:
        log = guest.sh("tail -c 600 /tmp/sd/apt.log")
        notes["aptLog"] = clean(log.get("output", ""))[-600:]
    guest.put(os.path.join(HERE, "guest.py"), "/tmp/sd/guest.py")
    guest.put_text(json.dumps({"provider": "gemini", "apiKey": KEY, "baseUrl": "https://generativelanguage.googleapis.com/v1beta/openai", "model": MODEL}), "/tmp/sd/conf.json")
    guest.launch(
        "cd /tmp/sd/linux-unpacked && export DISPLAY=${DISPLAY:-:0} SAYDONE_E2E_HARNESS=1 SAYDONE_E2E_CONTROL_PORT=19222 && "
        f"nohup ./{APP_BIN} --no-sandbox > /tmp/sd/app.log 2>&1 &"
    )
    guest.launch("cd /tmp/sd && nohup python3 guest.py setup > /tmp/sd/setup.log 2>&1 &")
    setup = guest.wait_json("/tmp/sd/setup.json", 150)
    if not setup or not setup.get("ok"):
        log = guest.sh("tail -c 1500 /tmp/sd/app.log; echo; tail -c 400 /tmp/sd/setup.log")
        notes["startLog"] = clean(log.get("output", ""))[-1900:]
        raise RuntimeError("SayDone did not start in the test computer: " + clean((setup or {}).get("error", "no answer")) + " | " + json.dumps(notes))
    notes.update(setup)
    return notes


def one_task(env, app, tid):
    with open(f"evaluation_examples/examples/{app}/{tid}.json") as f:
        task = json.load(f)
    row = {"app": app, "id": tid, "instruction": task["instruction"], "check": str(task["evaluator"].get("func"))[:80]}
    began = time.time()
    try:
        env.reset(task_config=task)
    except Exception as e:
        row["setupError"] = clean(e)[:300]
        env.is_environment_used = True
        row["seconds"] = round(time.time() - began, 1)
        return row
    try:
        guest = Guest(env)
        row["start"] = start_saydone(guest)
        row["startSeconds"] = round(time.time() - began, 1)
        # The test's reference agents are told the computer's password in the same words.
        said = task["instruction"] + f"\n\nThis computer's password is '{env.client_password}', use it when administrator rights are needed."
        guest.put_text(said, "/tmp/sd/task.txt")
        guest.launch("cd /tmp/sd && nohup python3 guest.py run > /tmp/sd/run.log 2>&1 &")
        result = guest.wait_json("/tmp/sd/result.json", SECONDS)
        if result is None:
            guest.launch("cd /tmp/sd && python3 guest.py stop")
            time.sleep(6)
            result = guest.read_json("/tmp/sd/progress.json") or {}
            result["timedOut"] = True
        row["reply"] = clean(result.get("reply", ""))
        row["asked"] = [clean(a) for a in result.get("asked", [])]
        for k in ("timedOut", "stillAsking", "state", "seconds"):
            if result.get(k):
                row["taskSeconds" if k == "seconds" else k] = result[k]
        if result.get("error"):
            row["appError"] = clean(result["error"])
        tail = guest.sh("tail -c 2500 /tmp/sd/app.log")
        row["appLog"] = clean(tail.get("output", ""))[-2500:]
        gave_up = bool(GAVE_UP.search(row["reply"][:400])) or not row["reply"]
        row["said"] = "FAIL" if gave_up else "DONE"
        obs, _, _, _ = env.step(row["said"])
        shot = (obs or {}).get("screenshot")
        if shot:
            with open(os.path.join(OUT, f"{app}-{tid[:8]}.png"), "wb") as f:
                f.write(shot)
        try:
            score = float(env.evaluate())
            if score < 1.0 and NO_AI.search(row["reply"]):
                row["aiDidNotAnswer"] = True
            else:
                row["score"] = score
        except Exception as e:
            row["checkError"] = clean(e)[:300]
    except Exception as e:
        row["bridgeError"] = clean(e)[:2400]
        traceback.print_exc()
    # SayDone was put into this computer: the next task must get a fresh one.
    env.is_environment_used = True
    row["seconds"] = round(time.time() - began, 1)
    return row


def main():
    tasks = pick_tasks()
    print(f"{len(tasks)} tasks, model {MODEL}", flush=True)
    env = DesktopEnv(provider_name="docker", os_type="Ubuntu", action_space="pyautogui", headless=True, require_a11y_tree=False)
    rows = []
    report = {"test": "OSWorld", "tasks": os.environ.get("OSW_TASKS", "evaluation_examples/test_small.json"), "shard": os.environ.get("OSW_SHARD", "0/1"), "model": MODEL, "secondsPerTask": SECONDS, "rows": rows}
    try:
        silent = 0
        for app, tid in tasks:
            if silent >= 3:
                # Three tasks in a row without an answer from the AI: the key's limit is spent, the rest would be wasted.
                rows.append({"app": app, "id": tid, "notRun": "the AI stopped answering"})
                continue
            row = one_task(env, app, tid)
            rows.append(row)
            silent = silent + 1 if row.get("aiDidNotAnswer") else 0
            if row.get("aiDidNotAnswer"):
                time.sleep(90)
            scored = [r for r in rows if "score" in r]
            report["scored"] = len(scored)
            report["passed"] = sum(1 for r in scored if r["score"] >= 1.0)
            report["points"] = round(sum(r["score"] for r in scored), 3)
            with open(os.path.join(OUT, "results.json"), "w") as f:
                json.dump(report, f, indent=1, ensure_ascii=False)
            print(clean(f"{app} {tid[:8]} score={row.get('score')} said={row.get('said')} {row.get('seconds')}s :: {row.get('reply', '')[:160]!r} {row.get('setupError') or row.get('bridgeError') or row.get('checkError') or ''}"[:700]), flush=True)
    finally:
        env.close()
    print(f"scored {report.get('scored', 0)} of {len(tasks)}, passed {report.get('passed', 0)}", flush=True)


if __name__ == "__main__":
    main()
