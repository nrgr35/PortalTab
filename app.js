(() => {
  const channel = new BroadcastChannel('portaltab-sync');
  const canvas = document.querySelector('#world');
  const ctx = canvas.getContext('2d');
  const id = crypto.randomUUID().slice(0, 8);
  const peers = new Map();
  const ui = {
    status: document.querySelector('#status-label'),
    id: document.querySelector('#window-id'),
    peer: document.querySelector('#peer-label'),
    edge: document.querySelector('#edge-label'),
    coords: document.querySelector('#coords')
  };
  const ball = { x: innerWidth * .56, y: innerHeight * .53, vx: 0, vy: 0, radius: 11, held: false };
  let width = innerWidth;
  let height = innerHeight;
  let pixelRatio = Math.min(devicePixelRatio || 1, 2);
  let lastFrame = performance.now();
  let lastBounds = 0;
  let drag = null;
  let handoffLock = false;

  ui.id.textContent = id;
  const getBounds = () => ({ id, x: screenX, y: screenY + outerHeight - innerHeight, width: innerWidth, height: innerHeight, timestamp: Date.now() });

  function resize() {
    width = innerWidth;
    height = innerHeight;
    pixelRatio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    announceBounds();
  }

  function announceBounds() {
    const bounds = getBounds();
    channel.postMessage({ type: 'bounds', ...bounds });
    ui.coords.textContent = `${Math.round(bounds.x)}, ${Math.round(bounds.y)}  ·  ${width} × ${height}`;
  }

  function findNeighbour(side) {
    const own = getBounds();
    let best = null;
    for (const peer of peers.values()) {
      const overlap = Math.min(own.y + own.height, peer.y + peer.height) - Math.max(own.y, peer.y);
      if (overlap < 50) continue;
      const gap = side === 'right' ? peer.x - (own.x + own.width) : own.x - (peer.x + peer.width);
      if (gap >= -22 && gap < 100 && (!best || gap < best.gap)) best = { peer, gap, overlap };
    }
    return best;
  }

  function updateHud() {
    for (const [peerId, peer] of peers) if (Date.now() - peer.timestamp > 1500) peers.delete(peerId);
    const right = findNeighbour('right');
    const left = findNeighbour('left');
    const target = right || left;
    document.querySelector('.edge-right').classList.toggle('active', !!right);
    document.querySelector('.edge-left').classList.toggle('active', !!left);
    if (target) {
      ui.status.textContent = 'Portal connected';
      ui.peer.textContent = target.peer.id;
      ui.edge.textContent = right ? 'RIGHT ↗' : '← LEFT';
    } else {
      ui.status.textContent = peers.size ? 'Peer nearby' : 'Solo window';
      ui.peer.textContent = peers.size ? [...peers.keys()][0] : 'Looking around';
      ui.edge.textContent = '—';
    }
  }

  function launch(x, y, vx, vy) {
    ball.x = x;
    ball.y = y;
    ball.vx = vx;
    ball.vy = vy;
    ball.held = false;
    handoffLock = false;
  }

  function receiveHandoff(message) {
    if (message.to !== id) return;
    const own = getBounds();
    const x = Math.max(ball.radius + 2, Math.min(width - ball.radius - 2, message.screenX - own.x));
    const y = Math.max(ball.radius + 2, Math.min(height - ball.radius - 2, message.screenY - own.y));
    launch(x, y, message.vx, message.vy);
    channel.postMessage({ type: 'received', from: id, transferId: message.transferId });
  }

  channel.onmessage = ({ data }) => {
    if (!data || data.id === id) return;
    if (data.type === 'bounds') {
      peers.set(data.id, { ...data, timestamp: Date.now() });
      channel.postMessage({ type: 'hello', id, timestamp: Date.now() });
      updateHud();
    } else if (data.type === 'hello') {
      announceBounds();
    } else if (data.type === 'handoff') {
      receiveHandoff(data);
    } else if (data.type === 'received' && data.transferId === handoffLock) {
      handoffLock = false;
    }
  };

  function tryHandoff(side) {
    if (handoffLock) return false;
    const neighbour = findNeighbour(side);
    if (!neighbour) return false;
    const own = getBounds();
    const peer = neighbour.peer;
    const transferId = crypto.randomUUID();
    const screenX = own.x + ball.x;
    const screenY = own.y + ball.y;
    handoffLock = transferId;
    ball.held = true;
    channel.postMessage({
      type: 'handoff', from: id, to: peer.id, transferId,
      screenX, screenY, vx: ball.vx, vy: ball.vy, radius: ball.radius, timestamp: Date.now()
    });
    setTimeout(() => {
      if (handoffLock === transferId) {
        handoffLock = false;
        ball.held = false;
        ball.x = side === 'right' ? width - ball.radius : ball.radius;
        ball.vx *= -0.45;
      }
    }, 260);
    return true;
  }

  function draw(now) {
    const dt = Math.min((now - lastFrame) / 1000, .035);
    lastFrame = now;
    if (!ball.held && !drag) {
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      const friction = Math.pow(.999, dt * 60);
      ball.vx *= friction;
      ball.vy *= friction;
      if (ball.y < ball.radius) { ball.y = ball.radius; ball.vy = Math.abs(ball.vy) * .84; }
      if (ball.y > height - ball.radius) { ball.y = height - ball.radius; ball.vy = -Math.abs(ball.vy) * .84; }
      if (ball.x < ball.radius && !tryHandoff('left')) { ball.x = ball.radius; ball.vx = Math.abs(ball.vx) * .84; }
      if (ball.x > width - ball.radius && !tryHandoff('right')) { ball.x = width - ball.radius; ball.vx = -Math.abs(ball.vx) * .84; }
    }
    paint(now);
    if (now - lastBounds > 450) { lastBounds = now; announceBounds(); updateHud(); }
    requestAnimationFrame(draw);
  }

  function paint(now) {
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.strokeStyle = 'rgba(189, 216, 168, .12)';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 7]);
    ctx.beginPath();
    ctx.arc(width * .5, height * .54, Math.min(width, height) * .25, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    if (!ball.held) {
      const pulse = 1 + Math.sin(now * .004) * .045;
      const glow = ctx.createRadialGradient(ball.x, ball.y, 0, ball.x, ball.y, ball.radius * 3.4);
      glow.addColorStop(0, 'rgba(197,243,106,.34)');
      glow.addColorStop(1, 'rgba(197,243,106,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(ball.x, ball.y, ball.radius * 3.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d3ff86';
      ctx.beginPath(); ctx.arc(ball.x, ball.y, ball.radius * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.8)';
      ctx.beginPath(); ctx.arc(ball.x - 3, ball.y - 3, 2, 0, Math.PI * 2); ctx.fill();
    }
    if (drag) {
      ctx.strokeStyle = 'rgba(197,243,106,.75)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(drag.startX, drag.startY); ctx.lineTo(drag.x, drag.y); ctx.stroke();
    }
  }

  canvas.addEventListener('pointerdown', event => {
    const rect = canvas.getBoundingClientRect();
    drag = { startX: event.clientX - rect.left, startY: event.clientY - rect.top, x: event.clientX - rect.left, y: event.clientY - rect.top };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (!drag) return;
    const rect = canvas.getBoundingClientRect();
    drag.x = event.clientX - rect.left; drag.y = event.clientY - rect.top;
  });
  canvas.addEventListener('pointerup', event => {
    if (!drag) return;
    const rect = canvas.getBoundingClientRect();
    const endX = event.clientX - rect.left; const endY = event.clientY - rect.top;
    const dx = drag.startX - endX; const dy = drag.startY - endY;
    const speed = Math.min(1350, Math.hypot(dx, dy) * 5.5);
    const angle = Math.atan2(dy, dx);
    launch(drag.startX, drag.startY, Math.cos(angle) * speed, Math.sin(angle) * speed);
    drag = null;
  });
  document.querySelector('#spawn').addEventListener('click', () => {
    const angle = Math.random() * Math.PI * 1.1 - Math.PI * .55;
    launch(width * .48, height * (.38 + Math.random() * .24), Math.cos(angle) * 480, Math.sin(angle) * 360);
  });
  addEventListener('resize', resize);
  addEventListener('beforeunload', () => { channel.postMessage({ type: 'bye', id }); channel.close(); });
  resize();
  requestAnimationFrame(draw);
})();
