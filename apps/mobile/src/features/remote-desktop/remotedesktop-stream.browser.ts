import {
  buildDirectRemoteDesktopWsUrl,
  createRemoteDesktopClient,
  type RemoteDesktopClientHandle,
} from "@t3tools/client-runtime/remote-desktop/client";
import type { RemoteDesktopInputEvent, RemoteDesktopQualityPreset } from "@t3tools/contracts";

import type { MobileRemoteDesktopConfiguration } from "./remote-desktop-document";

declare global {
  interface Window {
    ReactNativeWebView: { postMessage: (message: string) => void };
  }
}

let activeClient: RemoteDesktopClientHandle | null = null;
let viewOnly = false;
let hostAllowsControl = true;
let interactionMode: "touchpad" | "direct" = "direct";
let cursorX = 0.5;
let cursorY = 0.5;
let cursorDot: HTMLDivElement | null = null;
let viewportEl: HTMLDivElement | null = null;
let stageEl: HTMLDivElement | null = null;
let zoomScale = 1;
let panX = 0;
let panY = 0;
let lastPostedZoom = 1;
let postBridgeMessage: ((message: object) => void) | null = null;

const MIN_ZOOM = 1;
const MAX_ZOOM = 5;

function canControl(): boolean {
  return !viewOnly && hostAllowsControl && activeClient !== null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clampPan() {
  if (!stageEl || zoomScale <= 1.01) {
    zoomScale = 1;
    panX = 0;
    panY = 0;
    return;
  }
  const rect = stageEl.getBoundingClientRect();
  const maxPanX = (rect.width * (zoomScale - 1)) / 2;
  const maxPanY = (rect.height * (zoomScale - 1)) / 2;
  panX = clamp(panX, -maxPanX, maxPanX);
  panY = clamp(panY, -maxPanY, maxPanY);
}

function applyViewportTransform() {
  clampPan();
  if (viewportEl) {
    viewportEl.style.transform = `translate3d(${panX.toFixed(1)}px, ${panY.toFixed(1)}px, 0) scale(${zoomScale.toFixed(3)})`;
  }
  const rounded = Math.round(zoomScale * 10) / 10;
  if (rounded !== lastPostedZoom) {
    lastPostedZoom = rounded;
    postBridgeMessage?.({ type: "zoom", scale: rounded });
  }
}

function updateCursorDot() {
  if (!cursorDot) return;
  if (interactionMode === "touchpad" && canControl()) {
    cursorDot.style.display = "block";
    cursorDot.style.left = `${cursorX * 100}%`;
    cursorDot.style.top = `${cursorY * 100}%`;
  } else {
    cursorDot.style.display = "none";
  }
}

function showTapFeedback(clientX: number, clientY: number, isRightClick = false) {
  if (!stageEl) return;
  const ring = document.createElement("div");
  Object.assign(ring.style, {
    position: "fixed",
    left: `${clientX}px`,
    top: `${clientY}px`,
    width: "28px",
    height: "28px",
    borderRadius: "9999px",
    border: `2px solid ${isRightClick ? "rgba(251, 191, 36, 0.95)" : "rgba(56, 189, 248, 0.95)"}`,
    background: isRightClick ? "rgba(251, 191, 36, 0.2)" : "rgba(56, 189, 248, 0.2)",
    transform: "translate(-50%, -50%) scale(0.7)",
    opacity: "1",
    pointerEvents: "none",
    transition: "transform 180ms ease-out, opacity 180ms ease-out",
    zIndex: "20",
  });
  stageEl.append(ring);
  requestAnimationFrame(() => {
    ring.style.transform = "translate(-50%, -50%) scale(1.35)";
    ring.style.opacity = "0";
  });
  setTimeout(() => ring.remove(), 200);
}

export function resetZoom() {
  zoomScale = 1;
  panX = 0;
  panY = 0;
  applyViewportTransform();
}

export function stop() {
  activeClient?.stop();
  activeClient = null;
}

export function setInteractionMode(mode: "touchpad" | "direct") {
  interactionMode = mode;
  updateCursorDot();
}

export function setViewOnly(next: boolean) {
  viewOnly = next;
  updateCursorDot();
}

export function setDisplay(displayId: string) {
  activeClient?.setDisplay(displayId);
}

export function setQuality(quality: RemoteDesktopQualityPreset) {
  activeClient?.setQuality(quality);
}

export function reconnect(transport?: "auto" | "direct" | "relay") {
  activeClient?.reconnect(transport);
}

export function sendInput(event: RemoteDesktopInputEvent) {
  if (!canControl()) return;
  activeClient?.sendInput(event);
}

export function sendVirtualClick(
  button: "left" | "right" | "middle",
  action: "click" | "double_click" = "click",
) {
  if (!canControl()) return;
  activeClient?.sendInput({
    type: "mouse_button",
    button,
    action,
    x: cursorX,
    y: cursorY,
  });
}

export function start(configuration: MobileRemoteDesktopConfiguration) {
  stop();
  hostAllowsControl = configuration.initialAllowControl;
  viewOnly = !configuration.initialAllowControl;
  interactionMode = "direct";
  cursorX = 0.5;
  cursorY = 0.5;
  zoomScale = 1;
  panX = 0;
  panY = 0;
  lastPostedZoom = 1;

  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- React Native WebView bridge takes one string argument.
  const post = (message: object) => window.ReactNativeWebView.postMessage(JSON.stringify(message));
  postBridgeMessage = post;

  window.addEventListener("pagehide", stop);
  window.addEventListener("beforeunload", stop);

  Object.assign(document.documentElement.style, {
    height: "100%",
    width: "100%",
    overflow: "hidden",
    background: "#000",
  });
  Object.assign(document.body.style, {
    margin: "0",
    height: "100%",
    width: "100%",
    overflow: "hidden",
    background: "#000",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    touchAction: "none",
    userSelect: "none",
    webkitUserSelect: "none",
  });

  const stage = document.createElement("div");
  stageEl = stage;
  Object.assign(stage.style, {
    position: "relative",
    width: "100%",
    height: "100%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    touchAction: "none",
  });

  const viewport = document.createElement("div");
  viewportEl = viewport;
  Object.assign(viewport.style, {
    position: "relative",
    width: "100%",
    height: "100%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    transformOrigin: "center center",
    willChange: "transform",
    touchAction: "none",
  });

  const canvas = document.createElement("canvas");
  Object.assign(canvas.style, {
    maxWidth: "100%",
    maxHeight: "100%",
    objectFit: "contain",
    display: "block",
    touchAction: "none",
  });

  cursorDot = document.createElement("div");
  Object.assign(cursorDot.style, {
    position: "absolute",
    width: "14px",
    height: "14px",
    borderRadius: "9999px",
    border: "2px solid #fff",
    background: "rgba(56, 189, 248, 0.85)",
    boxShadow: "0 0 8px rgba(0,0,0,0.65)",
    transform: "translate(-50%, -50%)",
    pointerEvents: "none",
    display: "none",
  });

  viewport.append(canvas, cursorDot);
  stage.append(viewport);
  document.body.replaceChildren(stage);
  updateCursorDot();
  applyViewportTransform();

  const peerId = `m_${Math.random().toString(36).slice(2, 12)}`;
  const directWsUrl =
    configuration.directOrigin && configuration.directWsPath && configuration.directTicket
      ? buildDirectRemoteDesktopWsUrl(
          configuration.directOrigin,
          configuration.directWsPath,
          configuration.directTicket,
          peerId,
        )
      : null;

  activeClient = createRemoteDesktopClient(
    {
      directWsUrl,
      relayUrl: configuration.relayUrl ?? null,
      relayAccessToken: configuration.relayAccessToken ?? null,
      masterKey: configuration.masterKey,
      transportPreference: "auto",
    },
    canvas,
    {
      onStatus: (status, detail) => post({ type: "status", status, detail }),
      onSessionInfo: (info) => {
        hostAllowsControl = info.allowControl;
        if (!info.allowControl) viewOnly = true;
        updateCursorDot();
        post({ type: "session_info", info });
      },
      onStats: (stats) => post({ type: "stats", stats }),
      onCaptureError: (message) => post({ type: "capture_error", message }),
    },
  );

  // Mobile gesture handling: Direct Touch (default), Touchpad, and Two-Finger Pinch-to-Zoom & Pan
  let startTouchX = 0;
  let startTouchY = 0;
  let lastTouchX = 0;
  let lastTouchY = 0;
  let moved = false;
  let touchStartAt = 0;
  let lastTapAt = 0;
  let lastTapX = 0;
  let lastTapY = 0;
  let maxFingers = 0;
  let dragging = false;
  let longPressFired = false;
  let longPressTimer: ReturnType<typeof setTimeout> | null = null;
  let lastMoveEmitAt = 0;

  // Pinch-to-zoom / two-finger pan state
  let pinchActive = false;
  let wasPinching = false;
  let pinchStartDist = 0;
  let pinchStartMidX = 0;
  let pinchStartMidY = 0;
  let pinchStartScale = 1;
  let pinchStartPanX = 0;
  let pinchStartPanY = 0;
  let lastTwoFingerMidX = 0;
  let lastTwoFingerMidY = 0;

  const clearLongPress = () => {
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    }
  };

  const toCanvasNorm = (clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: 0.5, y: 0.5 };
    return {
      x: clamp((clientX - rect.left) / rect.width, 0, 1),
      y: clamp((clientY - rect.top) / rect.height, 0, 1),
    };
  };

  const beginPinch = (t0: Touch, t1: Touch) => {
    clearLongPress();
    if (dragging && canControl()) {
      dragging = false;
      activeClient?.sendInput({
        type: "mouse_button",
        button: "left",
        action: "up",
        x: cursorX,
        y: cursorY,
      });
    }
    pinchActive = true;
    pinchStartDist = Math.max(1, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY));
    pinchStartMidX = (t0.clientX + t1.clientX) / 2;
    pinchStartMidY = (t0.clientY + t1.clientY) / 2;
    lastTwoFingerMidX = pinchStartMidX;
    lastTwoFingerMidY = pinchStartMidY;
    pinchStartScale = zoomScale;
    pinchStartPanX = panX;
    pinchStartPanY = panY;
  };

  stage.addEventListener(
    "touchstart",
    (event) => {
      event.preventDefault();
      clearLongPress();
      maxFingers = Math.max(maxFingers, event.touches.length);

      if (event.touches.length >= 2) {
        const t0 = event.touches[0]!;
        const t1 = event.touches[1]!;
        beginPinch(t0, t1);
        return;
      }

      const t0 = event.touches[0];
      if (!t0) return;
      startTouchX = t0.clientX;
      startTouchY = t0.clientY;
      lastTouchX = t0.clientX;
      lastTouchY = t0.clientY;
      moved = false;
      dragging = false;
      longPressFired = false;
      pinchActive = false;
      wasPinching = false;
      touchStartAt = Date.now();

      if (!canControl()) return;

      if (interactionMode === "direct") {
        longPressTimer = setTimeout(() => {
          if (!moved && !pinchActive && canControl()) {
            longPressFired = true;
            const pt = toCanvasNorm(startTouchX, startTouchY);
            cursorX = pt.x;
            cursorY = pt.y;
            showTapFeedback(startTouchX, startTouchY, true);
            activeClient?.sendInput({
              type: "mouse_button",
              button: "right",
              action: "click",
              x: cursorX,
              y: cursorY,
            });
          }
        }, 480);
      } else {
        longPressTimer = setTimeout(() => {
          if (!moved && !pinchActive && canControl()) {
            dragging = true;
            activeClient?.sendInput({
              type: "mouse_button",
              button: "left",
              action: "down",
              x: cursorX,
              y: cursorY,
            });
          }
        }, 380);
      }
    },
    { passive: false },
  );

  stage.addEventListener(
    "touchmove",
    (event) => {
      event.preventDefault();

      if (event.touches.length >= 2) {
        const t0 = event.touches[0]!;
        const t1 = event.touches[1]!;
        if (!pinchActive) {
          beginPinch(t0, t1);
          return;
        }
        const dist = Math.max(1, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY));
        const midX = (t0.clientX + t1.clientX) / 2;
        const midY = (t0.clientY + t1.clientY) / 2;
        const distDelta = Math.abs(dist - pinchStartDist);
        const midDx = midX - lastTwoFingerMidX;
        const midDy = midY - lastTwoFingerMidY;
        lastTwoFingerMidX = midX;
        lastTwoFingerMidY = midY;

        if (distDelta > 10 || zoomScale > 1.02 || pinchStartScale > 1.02) {
          wasPinching = true;
          moved = true;
          const nextScale = clamp(pinchStartScale * (dist / pinchStartDist), MIN_ZOOM, MAX_ZOOM);
          const stageRect = stage.getBoundingClientRect();
          const cx = stageRect.left + stageRect.width / 2;
          const cy = stageRect.top + stageRect.height / 2;
          const scaleRatio = nextScale / pinchStartScale;
          const anchorOffsetX = pinchStartMidX - cx - pinchStartPanX;
          const anchorOffsetY = pinchStartMidY - cy - pinchStartPanY;
          zoomScale = nextScale;
          panX = pinchStartPanX + (midX - pinchStartMidX) + anchorOffsetX * (1 - scaleRatio);
          panY = pinchStartPanY + (midY - pinchStartMidY) + anchorOffsetY * (1 - scaleRatio);
          applyViewportTransform();
          return;
        }

        if (canControl() && (Math.abs(midDx) > 1 || Math.abs(midDy) > 1)) {
          moved = true;
          const now = performance.now();
          if (now - lastMoveEmitAt < 16) return;
          lastMoveEmitAt = now;
          activeClient?.sendInput({
            type: "mouse_scroll",
            deltaX: -midDx * 2,
            deltaY: -midDy * 2,
            x: cursorX,
            y: cursorY,
          });
        }
        return;
      }

      if (pinchActive) return;

      const t0 = event.touches[0];
      if (!t0) return;

      const dx = t0.clientX - lastTouchX;
      const dy = t0.clientY - lastTouchY;
      lastTouchX = t0.clientX;
      lastTouchY = t0.clientY;
      const totalDist = Math.hypot(t0.clientX - startTouchX, t0.clientY - startTouchY);

      if (totalDist > 8) {
        moved = true;
        clearLongPress();
      }

      if (!canControl()) {
        if (zoomScale > 1.02) {
          panX += dx;
          panY += dy;
          applyViewportTransform();
        }
        return;
      }

      if (!moved) return;

      const now = performance.now();
      if (now - lastMoveEmitAt < 16) return;
      lastMoveEmitAt = now;

      if (interactionMode === "direct") {
        if (!dragging) {
          const startPt = toCanvasNorm(startTouchX, startTouchY);
          cursorX = startPt.x;
          cursorY = startPt.y;
          activeClient?.sendInput({
            type: "mouse_button",
            button: "left",
            action: "down",
            x: cursorX,
            y: cursorY,
          });
          dragging = true;
        }
        const pt = toCanvasNorm(t0.clientX, t0.clientY);
        cursorX = pt.x;
        cursorY = pt.y;
        activeClient?.sendInput({ type: "mouse_move", x: cursorX, y: cursorY });
        return;
      }

      const rect = stage.getBoundingClientRect();
      const speed = 1.65 / zoomScale;
      cursorX = clamp(cursorX + (dx * speed) / Math.max(1, rect.width), 0, 1);
      cursorY = clamp(cursorY + (dy * speed) / Math.max(1, rect.height), 0, 1);
      updateCursorDot();
      activeClient?.sendInput({ type: "mouse_move", x: cursorX, y: cursorY });
    },
    { passive: false },
  );

  stage.addEventListener(
    "touchend",
    (event) => {
      clearLongPress();
      event.preventDefault();

      if (event.touches.length > 0) return;

      const finishedPinch = wasPinching;
      pinchActive = false;
      wasPinching = false;

      if (!canControl() || finishedPinch) {
        maxFingers = 0;
        return;
      }

      if (dragging) {
        dragging = false;
        activeClient?.sendInput({
          type: "mouse_button",
          button: "left",
          action: "up",
          x: cursorX,
          y: cursorY,
        });
        maxFingers = 0;
        return;
      }

      const duration = Date.now() - touchStartAt;
      if (!moved && !longPressFired && duration < 350) {
        if (maxFingers >= 2) {
          if (interactionMode === "direct") {
            const pt = toCanvasNorm(startTouchX, startTouchY);
            cursorX = pt.x;
            cursorY = pt.y;
            showTapFeedback(startTouchX, startTouchY, true);
          }
          sendVirtualClick("right", "click");
        } else {
          if (interactionMode === "direct") {
            const pt = toCanvasNorm(startTouchX, startTouchY);
            cursorX = pt.x;
            cursorY = pt.y;
            showTapFeedback(startTouchX, startTouchY, false);
          }
          const now = Date.now();
          const isDouble =
            now - lastTapAt < 300 &&
            Math.hypot(startTouchX - lastTapX, startTouchY - lastTapY) < 36;
          lastTapAt = now;
          lastTapX = startTouchX;
          lastTapY = startTouchY;
          sendVirtualClick("left", isDouble ? "double_click" : "click");
        }
      }
      maxFingers = 0;
    },
    { passive: false },
  );
}
