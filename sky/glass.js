// The picture and each successive garden are drawn from the same full-size
// source. A smaller world inherits the live droplets, not a still thumbnail.
const SkyGlass = (() => {
  const {clamp, smooth, flowers, phase, framing} = SkyRain;
  const tau = 2 * Math.PI;
  const palette = [
    {ink: '#3c236b', color: '#bc90ff', light: '#f8edff', shade: '#74499c'},
    {ink: '#833418', color: '#ffaf32', light: '#fff6b9', shade: '#e2661b'}
  ];
  const aperture = 54;
  const circle = (ctx, x, y, r) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, tau);
  };

  // Make two small pearl textures once. A specular crescent and a sliver
  // of the actual garden give the moving rain the same light as the drop.
  function pearl(image, voice) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 144;
    const ctx = canvas.getContext('2d');
    const c = palette[voice];
    ctx.translate(72, 72);
    circle(ctx, 0, 0, 52);
    ctx.save();
    ctx.clip();
    ctx.drawImage(image, -79, -53, 159, 106);
    const g = ctx.createRadialGradient(8, 28, 3, 0, 0, 52);
    g.addColorStop(0, c.light);
    g.addColorStop(.36, c.color + 'd0');
    g.addColorStop(.78, c.shade + 'ee');
    g.addColorStop(.98, c.ink);
    g.addColorStop(1, '#2e3231');
    ctx.fillStyle = g;
    ctx.fillRect(-54, -54, 108, 108);
    ctx.restore();
    ctx.lineWidth = 3;
    ctx.strokeStyle = c.light;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-15, -30, 23, 9, -.42, 0, tau);
    ctx.fillStyle = '#ffffffea';
    ctx.fill();
    circle(ctx, 12, -35, 3);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, 45, .31, 1.7);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#ffffffbc';
    ctx.stroke();
    return canvas;
  }

  function bead(ctx, texture, x, y, radius) {
    const r = radius * 72 / 52;
    ctx.drawImage(texture, x - r, y - r, 2 * r, 2 * r);
  }

  function light(ctx, x, y, r, color) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color + 'ee');
    g.addColorStop(.24, color + '96');
    g.addColorStop(1, color + '00');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  function sparkle(ctx, x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.quadraticCurveTo(x + .14*r, y - .14*r, x + .7*r, y);
    ctx.quadraticCurveTo(x + .14*r, y + .14*r, x, y + r);
    ctx.quadraticCurveTo(x - .14*r, y + .14*r, x - .7*r, y);
    ctx.quadraticCurveTo(x - .14*r, y - .14*r, x, y - r);
    ctx.fill();
  }

  // A breath of pollen leaves the flower as the water arrives. Each seed
  // follows its own ballistic arc toward the little garden's local ground.
  function bloom(ctx, v, t, size, quiet) {
    if (t <= 0 || t >= 1) return;
    const {x, y} = flowers[v], c = palette[v];
    ctx.save();
    ctx.globalAlpha *= Math.sin(Math.PI * Math.sqrt(t));
    light(ctx, x, y, size * 124, c.light);
    if (!quiet) {
      for (let j = 0; j < 34; j++) {
        const a = j * 2.39996 + v;
        const d = size * (30 + t * (118 + (j * 97 % 172)));
        const xx = x + d * Math.cos(a);
        const yy = y + .74 * d * Math.sin(a) + size * (v ? -1 : 1) * 90 * t * t;
        const r = size * (2 + j % 5) * (1.3 - t);
        if (j % 3 === 0) sparkle(ctx, xx, yy, r * 1.9, c.light);
        else {
          ctx.beginPath();
          ctx.ellipse(xx, yy, r, r * .52, a + t * 3, 0, tau);
          ctx.fillStyle = j % 2 ? c.color : c.light;
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  // Bézier arcs bring the written line into the drop, then carry the reply
  // into the opposite flower. Adjacent beads lift off in writing order.
  function flying(p, target, u, bend) {
    const a = smooth(u);
    const bulge = 4 * a * (1 - a);
    return {x: p.x + (target.x - p.x) * a + bulge * bend,
            y: p.y + (target.y - p.y) * a - bulge * (46 + .25 * Math.abs(p.y - target.y))};
  }

  function filament(ctx, path, size, c) {
    if (path.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(path[0].x, path[0].y);
    for (let j = 1; j < path.length - 1; j++) {
      const a = path[j], b = path[j+1];
      ctx.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
    }
    const last = path[path.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.strokeStyle = c.ink + '9c';
    ctx.lineWidth = 5.1 * size;
    ctx.stroke();
    ctx.strokeStyle = c.color;
    ctx.lineWidth = 3.4 * size;
    ctx.stroke();
    ctx.strokeStyle = c.light;
    ctx.lineWidth = 1.35 * size;
    ctx.stroke();
  }

  function trail(ctx, textures, duet, time, reply, unit, quiet) {
    if (time < 0) return;
    const {line, direction, lead, live} = duet;
    const v = reply ? 1 - lead : lead;
    const c = palette[v], sign = reply ? -direction : direction;
    const after = live ? -1 : time - line.duration;
    const travel = reply ? 790 : 560;
    const spread = reply ? 330 : 240;
    if (after > travel + spread) return;
    const goal = reply ? {x: sign * flowers[v].x, y: sign * flowers[v].y} : {x: 0, y: 0};
    const flight = p => (after - spread * p.t / Math.max(line.duration, 1)) / travel;
    const bend = v ? -80 : 80;
    const landed = after >= 0 && !quiet;
    const path = [];
    for (const p of line.path) {
      if (p.t > time) break;
      path.push(landed ? flying(p, goal, flight(p), bend) : p);
    }
    if (!path.length) return;
    const end = path[path.length - 1];
    ctx.save();
    ctx.scale(sign, sign);
    if (quiet && after > 0) ctx.globalAlpha *= 1 - smooth(after / (travel + spread));
    // Let go of the thread first, then watch its separate drops fall.
    ctx.save();
    if (landed) ctx.globalAlpha *= 1 - smooth(after / (travel * .72));
    filament(ctx, path, unit, c);
    ctx.restore();
    const stride = Math.max(1, Math.ceil(line.beads.length / 140));
    for (let i = 0; i < line.beads.length; i += stride) {
      const p = line.beads[i];
      if (p.t > time) break;
      const u = landed ? clamp(flight(p) - .09 * Math.sin(i * 2.4)) : 0;
      if (u >= 1) continue;
      const curve = bend + 57 * Math.sin(i * 2.4);
      const point = landed ? flying(p, goal, u, curve) : p;
      const age = time - p.t;
      const r = unit * (i % 4 === 0 ? 10 : i % 2 ? 4 : 6) * (1 - u * .6);
      if (u > .04 && u < .97) {
        const prev = flying(p, goal, u - .05, curve);
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(point.x, point.y);
        ctx.lineWidth = r * .67;
        ctx.strokeStyle = c.light + 'aa';
        ctx.stroke();
      }
      bead(ctx, textures[v], point.x, point.y, r);
      if (!quiet && i % 2 === 0 && age < 1100) {
        const a = i * 2.4, h = age / 1100;
        const distance = (12 + 45 * h) * unit;
        sparkle(ctx, point.x + Math.cos(a) * distance, point.y + Math.sin(a) * distance,
          (1 - h) * unit * 7, c.light);
      }
    }
    const focus = 1 - smooth((after - spread) / travel);
    if (focus > 0) {
      light(ctx, end.x, end.y, 38 * unit * focus, c.color);
      bead(ctx, textures[v], end.x, end.y, 15 * unit * focus);
    }
    ctx.restore();
  }

  function rain(ctx, textures, duets, now, unit, quiet) {
    for (const duet of duets) {
      const {elapsed, reply} = phase(duet, now);
      if (elapsed < 0) continue;
      bloom(ctx, duet.lead, elapsed / 940, .66, quiet);
      trail(ctx, textures, duet, elapsed, false, unit, quiet);
      if (duet.live) continue;
      if (reply > -330 && reply < 500) {
        const t = (reply + 330) / 830;
        ctx.save();
        ctx.globalAlpha *= Math.sin(Math.PI * t);
        circle(ctx, 0, 0, quiet ? 62 : 56 + t * 48);
        ctx.strokeStyle = palette[1 - duet.lead].light;
        ctx.lineWidth = 2.7 * unit;
        ctx.stroke();
        ctx.restore();
      }
      trail(ctx, textures, duet, reply, true, unit, quiet);
      bloom(ctx, 1 - duet.lead, (reply - duet.line.duration - 650) / 1240, 1, quiet);
    }
  }

  function renderer(canvas, image) {
    const ctx = canvas.getContext('2d');
    const textures = [pearl(image, 0), pearl(image, 1)];
    let w, h, density, fit;
    function resize(width, height) {
      w = Math.max(1, width);
      h = Math.max(1, height);
      density = Math.min(devicePixelRatio || 1, 2.5, Math.sqrt(4000000 / (w*h)));
      canvas.width = Math.round(w * density);
      canvas.height = Math.round(h * density);
      fit = framing(w, h, 0);
    }

    function render(now, angle, zoom, duets, quiet, pointer) {
      const diagonal = Math.hypot(w, h) / 2;
      const unit = Math.min(2.25, Math.max(.8, Math.sqrt(1 / fit)));
      let scale = framing(w, h, angle) * Math.exp(zoom);
      // A parent may be discarded only after its child's circular opening
      // covers every pixel. At that point dividing by eight is invisible.
      // The highlight and rim live outside a radius of 32 on the parent.
      while (scale * 31 >= diagonal + 2) scale /= 8;
      ctx.setTransform(density, 0, 0, density, canvas.width/2, canvas.height/2);
      ctx.clearRect(-w/2-1, -h/2-1, w+2, h+2);
      ctx.save();
      ctx.rotate(h > w ? angle - Math.PI/2 : angle);
      ctx.scale(scale, scale);

      function layer(s, depth) {
        // Crop the source before enlarging it. At high zoom a full 1536px
        // source rectangle would become a very large intermediate surface.
        const extent = Math.ceil((diagonal+2) / s);
        const x = Math.min(767, extent), y = Math.min(465, extent);
        const dw = x + Math.min(769, extent), dh = y + Math.min(559, extent);
        ctx.drawImage(image, 767 - x, 465 - y, dw, dh, -x, -y, dw, dh);
        const blend = smooth((s / fit - 1.02) / 1.25);
        if (blend > 0 && depth < 5) {
          ctx.save();
          circle(ctx, 0, 0, aperture);
          ctx.clip();
          ctx.save();
          ctx.scale(1/8, 1/8);
          ctx.globalAlpha *= blend;
          layer(s / 8, depth + 1);
          ctx.restore();
          const rim = ctx.createRadialGradient(0, 0, 32, 0, 0, aperture);
          rim.addColorStop(0, '#fff0');
          rim.addColorStop(.8, '#e0ffff22');
          rim.addColorStop(1, '#1a444c99');
          ctx.fillStyle = rim;
          ctx.fillRect(-54, -54, 108, 108);
          ctx.beginPath();
          ctx.ellipse(-12, -42, 16, 3.8, -.25, 0, tau);
          ctx.fillStyle = '#ffffffa6';
          ctx.fill();
          ctx.restore();
        }
        // Keep the inner miniature readable even when the outer world is
        // very close. Paint outside the aperture, then let the echo enter.
        ctx.save();
        if (blend > 0) {
          ctx.beginPath();
          ctx.rect(-extent-1, -extent-1, 2*extent+2, 2*extent+2);
          ctx.arc(0, 0, aperture, 0, tau, true);
          ctx.clip('evenodd');
        }
        rain(ctx, textures, duets, now, unit, quiet);
        ctx.restore();
      }
      layer(scale, 0);
      ctx.restore();

      if (pointer) {
        const progress = clamp((now - pointer.down) / 360);
        circle(ctx, pointer.x, pointer.y, 15 + 6 * progress);
        ctx.strokeStyle = '#18312eaa';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(pointer.x, pointer.y, 15 + 6 * progress, -Math.PI / 2, -Math.PI / 2 + progress * tau);
        ctx.strokeStyle = '#fff9cc';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    return {resize, render, get fit() {return fit;}, get portrait() {return h > w;}};
  }

  // The little score reads left to right. The same set of notes appears
  // above and below the staff on opposite halves, like the two gardens.
  function score(ctx, duet, now, portrait) {
    const {line, lead, live} = duet;
    const {elapsed, reply} = phase(duet, now);
    const duration = Math.max(280, line.duration);
    ctx.clearRect(0, 0, 680, 68);
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#e2ecd04a';
    ctx.beginPath();
    ctx.moveTo(0, 34); ctx.lineTo(680, 34);
    ctx.stroke();
    for (let i = 0; i < 2; i++) {
      const voice = i ? 1-lead : lead;
      const playhead = i ? (live ? -1 : reply) : elapsed;
      const color = palette[voice];
      for (const p of line.notes) {
        const x = 9 + 307 * p.t / duration + 355 * i;
        const height = SkyRain.toScreen(p, portrait).y;
        const y = 34 + (i ? -1 : 1) * Math.max(-25, Math.min(25, height/13));
        const active = playhead >= p.t;
        const recent = active && playhead - p.t < 170;
        circle(ctx, x, y, recent ? 6 : 3.2);
        ctx.fillStyle = recent ? color.light : color.color + (active ? 'ff' : '69');
        ctx.fill();
      }
    }
    sparkle(ctx, 340, 34, 11, '#ffecb7');
  }
  return {renderer, score};
})();
