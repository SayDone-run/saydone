# Runs inside the test computer of the OSWorld check, next to SayDone.
# It talks to SayDone's test door on this same computer and leaves what happened in /tmp/sd.
# Python's standard library only: the test computer has nothing of ours installed.
import json
import os
import sys
import time
import urllib.request

DOOR = "http://127.0.0.1:19222"
HOME = "/tmp/sd"


def call(route, body=None, timeout=60):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(DOOR + route, data=data, headers={"content-type": "application/json"}, method="POST" if data else "GET")
    with urllib.request.urlopen(req, timeout=timeout) as res:
        return json.loads(res.read().decode() or "null")


def leave(name, what):
    tmp = os.path.join(HOME, name + ".part")
    with open(tmp, "w") as f:
        json.dump(what, f)
    os.replace(tmp, os.path.join(HOME, name))


def setup():
    """Waits for SayDone, gives it the person's key and model, and removes the key file."""
    out = {"ok": False}
    try:
        health = None
        for _ in range(90):
            try:
                health = call("/health", timeout=5)
                break
            except Exception:
                time.sleep(1)
        if not health:
            raise RuntimeError("SayDone did not start")
        conf_path = os.path.join(HOME, "conf.json")
        with open(conf_path) as f:
            conf = json.load(f)
        os.remove(conf_path)
        saved = call("/save-key", {"provider": conf["provider"], "apiKey": conf["apiKey"]})
        call("/settings", {"provider": {"provider": conf["provider"], "baseUrl": conf["baseUrl"], "model": conf["model"], "hasStoredKey": True}})
        out = {"ok": True, "version": health.get("version"), "keyKept": bool(saved.get("roundtripMatched"))}
    except Exception as e:
        out["error"] = str(e)[:300]
    leave("setup.json", out)


def run():
    """Says the task to SayDone. Each approval card is answered yes, as a person who asked for the task would."""
    out = {"asked": [], "reply": "", "state": ""}
    began = time.time()
    try:
        with open(os.path.join(HOME, "task.txt")) as f:
            text = f.read()
        session = call("/command", {"text": text}, timeout=3600)
        while session.get("pendingConfirm") and len(out["asked"]) < 15:
            card = session["pendingConfirm"]
            action = card.get("action") or {}
            out["asked"].append(str(action.get("summary") or action.get("title") or "?")[:200])
            leave("progress.json", out)
            session = call("/resolve-confirm", {"id": card["id"], "approved": True}, timeout=3600)
        out["reply"] = str(session.get("assistantReply") or "")[:1500]
        out["state"] = str(session.get("state") or "")
        out["stillAsking"] = bool(session.get("pendingConfirm"))
    except Exception as e:
        out["error"] = str(e)[:300]
    out["seconds"] = round(time.time() - began, 1)
    leave("result.json", out)


def stop():
    try:
        call("/emergency-stop", {"source": "api"}, timeout=10)
    except Exception:
        pass


if __name__ == "__main__":
    {"setup": setup, "run": run, "stop": stop}[sys.argv[1]]()
