import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { clearTimeout, setTimeout } from "node:timers";
import { setTimeout as delay } from "node:timers/promises";

export const testUrl = process.env.THE_PLAN_TEST_URL || "http://127.0.0.1:5173/";

async function until(check, description, timeout = 15_000) {
  const end = Date.now() + timeout;
  let lastError;
  while (Date.now() < end) {
    try {
      const result = await check();
      if (result) return result;
    } catch (error) {
      lastError = error;
    }
    await delay(110);
  }
  throw new Error(description, { cause: lastError });
}

export async function withChrome(sprint, run, {disableWebgl=false} = {}) {
  const chromePath = process.env.THE_PLAN_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
  const output = join(process.cwd(), ".local", sprint);
  const profile = mkdtempSync(join(tmpdir(), "the-plan-browser-"));
  mkdirSync(output, { recursive: true });

  const browser = spawn(chromePath, [
    ...(disableWebgl ? ["--disable-webgl"] : []),
    "--headless=new", "--no-first-run", "--no-default-browser-check", "--enable-unsafe-swiftshader",
    "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank",
  ], { windowsHide: true, stdio: "ignore" });

  let socket;
  try {
    await new Promise((resolve, reject) => {
      browser.once("spawn", resolve);
      browser.once("error", reject);
    });
    const port = await until(() => readFileSync(join(profile, "DevToolsActivePort"), "utf8").split(/\r?\n/)[0], "Chrome non risponde");
    const targets = await (await globalThis.fetch("http://127.0.0.1:" + port + "/json/list")).json();
    socket = new globalThis.WebSocket(targets.find((target) => target.type === "page").webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener("error", reject, { once: true });
    });

    let nextId = 0;
    function cdp(method, params = {}) {
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        const finish = ({ data }) => {
          const response = JSON.parse(data);
          if (response.id !== id) return;
          clearTimeout(timeout);
          socket.removeEventListener("message", finish);
          if (response.error) reject(new Error(response.error.message));
          else resolve(response.result);
        };
        const timeout = setTimeout(() => {
          socket.removeEventListener("message", finish);
          reject(new Error("Timeout " + method));
        }, 12_000);
        socket.addEventListener("message", finish);
        socket.send(JSON.stringify({ id, method, params }));
      });
    }

    async function page(expression, awaitPromise = false) {
      const response = await cdp("Runtime.evaluate", { expression, awaitPromise, returnByValue: true });
      if (response.exceptionDetails) throw new Error(response.result.description ?? expression);
      return response.result.value;
    }

    const waitFor = (expression, description) => until(() => page(expression), description);
    const click = (selector) => page("document.querySelector(" + JSON.stringify(selector) + ").click()");
    const focus = (selector) => page("document.querySelector(" + JSON.stringify(selector) + ").focus()");
    const bounds = (selector) => page("document.querySelector(" + JSON.stringify(selector) + ").getBoundingClientRect().toJSON()");

    async function press(key, code) {
      const options = { key, code: key, nativeVirtualKeyCode: code, windowsVirtualKeyCode: code };
      const text = key === "Enter" ? "\r" : undefined;
      await cdp("Input.dispatchKeyEvent", { ...options, type: "keyDown", text, unmodifiedText: text });
      await cdp("Input.dispatchKeyEvent", { ...options, type: "keyUp" });
    }

    async function capture(name, width, height) {
      const { data } = await cdp("Page.captureScreenshot", { format: "png", fromSurface: true });
      const pixels = Buffer.from(data, "base64");
      assert.equal(pixels.readUInt32BE(16), width);
      assert.equal(pixels.readUInt32BE(20), height);
      writeFileSync(join(output, name + ".png"), pixels);
    }

    async function viewport(width, height, mobile = false, url = testUrl) {
      await cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
      await cdp("Emulation.setTouchEmulationEnabled", { enabled: mobile });
      await cdp("Page.navigate", { url });
      await waitFor("innerWidth === " + width + " && !!document.querySelector('.deep-space')?.dataset.renderer && document.querySelectorAll('.satellite').length === 6", "Home non disponibile");
    }

    async function tap(point) {
      await cdp("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
      await cdp("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }

    await cdp("Page.enable");
    await cdp("Page.bringToFront");
    await run({ cdp, page, waitFor, click, focus, bounds, press, capture, viewport, tap });
  } finally {
    socket?.close();
    browser.kill();
  }
}
