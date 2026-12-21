#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""验收脚本：对 Karakeep 扩展接口 /api/v1/netdisk/* 做一轮冒烟（写入→查询→更新→删除）。

复用 /opt/karakeep/openlist_sync.env 里的 KARAKEEP_BASE_URL 与 KARAKEEP_API_TOKEN。
用法：python3 test_netdisk_api.py [--env-file /opt/karakeep/openlist_sync.env]
"""

import argparse
import json
import os
import sys
import urllib.error
import urllib.request

HTTP_TIMEOUT_SECONDS = 20
TEST_PATH = "/__jyntau_sync_test__/冒烟测试.pdf"
TEST_URL = "http://127.0.0.1:5244/__jyntau_sync_test__/smoke.pdf"


def load_env_file(path: str) -> None:
    """读取 KEY=VALUE 配置到环境变量（不覆盖已有值）。"""
    if not path or not os.path.exists(path):
        return
    with open(path, "r", encoding="utf-8") as fp:
        for raw_line in fp:
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip()
            if key and key not in os.environ:
                os.environ[key] = value.strip().strip('"').strip("'")


def call(method: str, url: str, token: str, payload=None):
    """发送请求并返回 (状态码, 解析后的 JSON 或 None)。"""
    data = None
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/json"}
    if payload is not None:
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        headers["Content-Type"] = "application/json; charset=utf-8"
    request = urllib.request.Request(url, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=HTTP_TIMEOUT_SECONDS) as response:
            body = response.read().decode("utf-8")
            return response.status, (json.loads(body) if body else None)
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        try:
            parsed = json.loads(body)
        except ValueError:
            parsed = body[:300]
        return exc.code, parsed


def check(name: str, condition: bool, detail: str = "") -> None:
    """打印检查项，失败后抛断言。"""
    print(f"[{'PASS' if condition else 'FAIL'}] {name} {detail}")
    if not condition:
        raise AssertionError(name)


def main() -> int:
    """执行一轮完整的网盘台账接口冒烟。"""
    parser = argparse.ArgumentParser()
    parser.add_argument("--env-file", default=os.environ.get("OPENLIST_SYNC_ENV", "/opt/karakeep/openlist_sync.env"))
    args = parser.parse_args()
    load_env_file(args.env_file)
    base = os.environ.get("KARAKEEP_BASE_URL", "http://127.0.0.1:5250").rstrip("/")
    token = os.environ.get("KARAKEEP_API_TOKEN", "")
    if not token:
        print("缺少 KARAKEEP_API_TOKEN（请先填 openlist_sync.env）", file=sys.stderr)
        return 2

    payload = {
        "openlistPath": TEST_PATH,
        "url": TEST_URL,
        "name": "冒烟测试资源-可删除",
        "storageType": "other",
        "isFolder": False,
        "fileSize": 12345,
        "reason": "上线冒烟验证",
        "linkStatus": "available",
        "tags": ["冒烟测试", "网盘:其他网盘"],
    }
    status, created = call("POST", f"{base}/api/v1/netdisk/upsert", token, payload)
    check("POST /api/v1/netdisk/upsert", status in (200, 201) and bool(created.get("bookmarkId")), str(created))
    bookmark_id = created["bookmarkId"]
    try:
        status, listed = call("GET", f"{base}/api/v1/netdisk?q=__jyntau_sync_test__", token)
        items = (listed or {}).get("items", [])
        matched = [item for item in items if item["netdisk"]["openlistPath"] == TEST_PATH]
        check("GET /api/v1/netdisk 查询到测试条目", status == 200 and len(matched) == 1, f"items={len(items)}")
        check("备注/台账字段回显", matched[0]["netdisk"]["reason"] == payload["reason"], str(matched[0]["netdisk"].get("reason")))

        status, patched = call("PATCH", f"{base}/api/v1/netdisk/{bookmark_id}", token, {"linkStatus": "broken", "reason": "验证后删除"})
        netdisk_after = (patched or {}).get("netdisk", {})
        check("PATCH 更新链接状态", status == 200 and netdisk_after.get("linkStatus") == "broken", str(netdisk_after.get("linkStatus")))
    finally:
        status, _ = call("DELETE", f"{base}/api/v1/bookmarks/{bookmark_id}", token)
        check("DELETE 清理测试书签", status == 204, f"status={status}")
    status, listed = call("GET", f"{base}/api/v1/netdisk?q=__jyntau_sync_test__", token)
    check("清理后查询为空", status == 200 and not (listed or {}).get("items"), str((listed or {}).get("items")))
    print("ALL NETDISK API SMOKE CHECKS PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
