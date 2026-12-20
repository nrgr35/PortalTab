# PortalTab

A small two-window physics experiment. Open this page in two browser windows, put them side by side, and drag from a point on the canvas to flick the ball. The peer readout shows which edge is connected; a quiet edge stays a wall.

## Run it

Open `index.html` in a modern browser. If the browser restricts local files, serve this folder from a local static server instead. Open the same URL in two windows and arrange the inner viewports so their edges touch. Keep both windows at roughly the same vertical position. Browser tabs inside one window do not count as separate peers.

Click **Spawn a ball** for a quick launch, or drag against the direction you want it to travel. The app uses only browser APIs and vanilla JavaScript.

## How the handoff works

Each window announces its viewport rectangle every 450 ms. A neighbour is considered connected when the rectangles are within 100 screen pixels horizontally and overlap vertically by at least 50 pixels. The ball is integrated with elapsed frame time and bounces from unconnected edges. A transfer carries the ball's screen position and velocity; the receiving window subtracts its own screen origin to get local canvas coordinates. Peers older than 1.5 seconds are removed, so a closed window stops lighting the portal shortly after its last heartbeat.

## Questions

### 1. What is sent, and how is vertical alignment handled?

In `app.js`, `tryHandoff()` sends `type`, `from`, `to`, `transferId`, `screenX`, `screenY`, `vx`, `vy`, `radius`, and `timestamp`. `screenX` and `screenY` are the ball centre in desktop coordinates, calculated from this window's screen origin plus its local ball position. In `receiveHandoff()`, the receiving window subtracts its own `x` and `y` from those screen coordinates. That `message.screenY - own.y` conversion is the vertical adjustment: it keeps the ball at the same desktop height even if the receiving window sits lower on screen.

### 2. How does the edge crossing avoid duplicate balls?

On the frame the ball crosses an edge, `tryHandoff()` finds a live neighbour and creates a unique transfer ID. It immediately sets `handoffLock` and `ball.held`, so later frames cannot send another transfer and the sender no longer draws its copy. The recipient checks `to`, converts the coordinates, launches its ball, and replies with the transfer ID. The sender releases the lock when that reply arrives. If no reply arrives within 260 ms, it puts the ball back against the edge and bounces it inward. This short acknowledgement window avoids a duplicate while still recovering from a missed message.

## Visual check

For a quick look, open the page and use **Spawn a ball**. With a second window beside it, the lime edge glow and readout show the active connection. Drag on either canvas to send a ball toward that edge.
