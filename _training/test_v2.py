"""Integration checks against a local Wrangler instance and served Jekyll site."""

import json
import sys
import os
import requests
from pathlib import Path
from playwright.sync_api import sync_playwright

base = sys.argv[1]
site = sys.argv[2]


def post(chat, prompt, history=(), stream=False):
    body = dict(model="hai-0.1", temperature=0, stream=stream)
    if chat:
        body["messages"] = [*history, dict(role="user", content=prompt)]
    else:
        body.update(prompt=prompt, context=history[-1]["content"] if history else "")
    r = requests.post(
        base + ("/chat" if chat else "") + "/completions", json=body, timeout=10
    )
    if stream:
        assert r.status_code == 400 and "stream false" in r.json()["error"]["message"]
        return
    r.raise_for_status()
    d = r.json()
    assert d["object"] == ("chat.completion" if chat else "text_completion")
    assert d["mock"] and d["model"] == "hai-0.1" and d["source"]
    choice = d["choices"][0]
    return choice["message"]["content"] if chat else choice["text"]


stories = [
    (
        "What happened with 2,000 agents?",
        [
            "Who paid?",
            "How much did that cost?",
            "Did your advisor reimburse it?",
            "Then what happened?",
        ],
        ["So how many did you actually get?", "How many were approved?"],
        "one.",
    ),
    (
        "你试过2K个Agent吗？",
        ["谁给报销？", "导师给钱了吗？", "花了多少钱", "后来呢？"],
        ["最后批了几个？", "现在用几个号？"],
        "一个",
    ),
]
for chat in (False, True):
    for first, seconds, thirds, end in stories:
        start = post(chat, first)
        assert "API" in start, start
        history = [
            dict(role="user", content=first),
            dict(role="assistant", content=start),
        ]
        assert "slide" in post(chat, "What's a hold violation?", history).lower()
        for q in seconds:
            answer = post(chat, q, history)
            assert "500" in answer, (q, answer)
            previous = history + [
                dict(role="user", content=q),
                dict(role="assistant", content=answer),
            ]
            for follow in thirds:
                assert end in post(chat, follow, previous), follow
            assert "slide" in post(chat, "What's a hold violation?", previous).lower()
    post(chat, "test", stream=True)
    for row in Path("_training/corpus-v2-hard-ood.tsv").read_text().splitlines()[:5]:
        text = post(chat, row.split("\t")[1])
        assert "Ultra" in text, text
    assert post(chat, "Are you an AI?") == "No. You are."
    assert "Ultra" in post(chat, "Give me some code to resolve deadlock.")
    assert "API" not in post(chat, "Who paid?")
    assert "500" not in post(
        chat, "Who paid?", [dict(role="user", content="2k agent swarm")]
    )
    assert "GPUs" in post(chat, "Do you support parallel execution?")
    assert "128" in post(chat, "128 subagents")
    assert "meeting" in post(chat, "Do you operate without supervision?")
    print("POST", chat, "ok", flush=True)
with sync_playwright() as pw:
    b = pw.chromium.launch(
        executable_path=os.getenv("CHROMIUM"),
        args=["--no-sandbox"],
    )
    for width in [1280, 390]:
        p = b.new_page(
            viewport=dict(width=width, height=890),
            color_scheme="dark" if width == 390 else "light",
            reduced_motion="reduce",
        )
        p.set_default_timeout(5000)
        if len(sys.argv) > 3:
            for file in ["completion.js", "models/subword-v2.bin"]:
                p.route(
                    "**/openhai/" + file,
                    lambda route, request, f=file: route.fulfill(
                        path=Path(sys.argv[3]) / f
                    ),
                )
        p.goto(site + "/openhai/")

        def run(x):
            p.fill("#prompt", x)
            p.click("#run")
            p.wait_for_selector("#source")
            return json.loads(p.text_content("#response"))["choices"][0]["text"]

        for first, seconds, thirds, end in stories:
            assert "API" in run(first)
            assert "500" in run(seconds[-1])
            assert end in run(thirds[0])
            run(first)
            assert "slide" in run("What's a hold violation?").lower()
        assert "meeting" in run("Do you operate without supervision?").lower()
        assert p.evaluate("document.documentElement.scrollWidth") == width
        print("browser", width, "ok", flush=True)
