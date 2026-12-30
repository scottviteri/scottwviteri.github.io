(() => {
    "use strict";

    const TAU = Math.PI * 2;
    let majorRadius = 4.56;
    let minorRadius = 1;
    const MIN_FOV = 34;
    const MAX_FOV = 120;
    const DRAG_SENSITIVITY = 0.0016;
    const DRAG_THRESHOLD = 7;

    const canvas = document.getElementById("torus-canvas");
    const loading = document.getElementById("loading");
    const loadingText = document.getElementById("loading-text");
    const details = document.getElementById("details");
    const detailImage = document.getElementById("detail-image");
    const detailNumber = document.getElementById("detail-number");
    const detailCollection = document.getElementById("detail-collection");
    const detailSource = document.getElementById("detail-source");
    const detailTitle = document.getElementById("detail-title");
    const detailPrompt = document.getElementById("detail-prompt");
    const copyPrompt = document.getElementById("copy-prompt");
    const gestureHint = document.getElementById("gesture-hint");
    const hoverCard = document.getElementById("hover-card");
    const hoverNumber = document.getElementById("hover-number");
    const hoverTitle = document.getElementById("hover-title");
    const hoverCollection = document.getElementById("hover-collection");
    const ringMarker = document.getElementById("ring-marker");
    const tubeMarker = document.getElementById("tube-marker");
    const positionReadout = document.getElementById("position-readout");

    const gl = canvas.getContext("webgl2", {
        alpha: false,
        antialias: true,
        depth: true,
        powerPreference: "high-performance",
    });
    if (!gl) {
        loading.classList.add("is-error");
        loadingText.innerHTML = 'WebGL 2 is unavailable · <a href="../atlas/">open the flat map</a>';
        return;
    }

    let manifest;
    let config;
    let program;
    let vertexArray;
    let atlasTexture;
    let projectionLocation;
    let viewLocation;
    let tubeRotationLocation;
    let majorRadiusLocation;
    let hoveredLocation;
    let indexCount = 0;
    let placementOrder = [];
    let placementByItem = [];
    let surfaceCells = [];
    let surfaceRowColumns = [];
    let surfaceRowOffsets = [];
    let hoveredItem = -1;
    let activeItem = null;
    let ringAngle = 0;
    let gazeAngle = 0;
    let tubeRotation = 0;
    let fov = MAX_FOV;
    let velocityRing = 0;
    let velocityGaze = 0;
    let velocityTubeRotation = 0;
    let inertiaFrame = 0;
    let renderFrame = 0;
    let lastInertiaTime = 0;
    let drag = null;
    let pinch = null;
    let hoverPoint = null;
    let copyTimer = 0;
    const pointers = new Map();

    const projection = new Float32Array(16);
    const view = new Float32Array(16);

    const vertexShaderSource = `#version 300 es
        precision highp float;
        in vec3 aPosition;
        in vec2 aUv;
        in vec2 aLocal;
        in float aTile;
        uniform mat4 uProjection;
        uniform mat4 uView;
        uniform float uTubeRotation;
        uniform float uMajorRadius;
        out vec2 vUv;
        out vec2 vLocal;
        flat out float vTile;
        void main() {
            vUv = aUv;
            vLocal = aLocal;
            vTile = aTile;
            float radialLength = length(aPosition.xz);
            vec2 tubePoint = vec2(radialLength - uMajorRadius, aPosition.y);
            float cosine = cos(uTubeRotation);
            float sine = sin(uTubeRotation);
            vec2 rotatedTubePoint = vec2(
                tubePoint.x * cosine - tubePoint.y * sine,
                tubePoint.x * sine + tubePoint.y * cosine
            );
            vec2 radialDirection = aPosition.xz / radialLength;
            vec3 rotatedPosition = vec3(
                radialDirection.x * (uMajorRadius + rotatedTubePoint.x),
                rotatedTubePoint.y,
                radialDirection.y * (uMajorRadius + rotatedTubePoint.x)
            );
            gl_Position = uProjection * uView * vec4(rotatedPosition, 1.0);
        }
    `;

    const fragmentShaderSource = `#version 300 es
        precision highp float;
        uniform sampler2D uTexture;
        uniform float uHovered;
        in vec2 vUv;
        in vec2 vLocal;
        flat in float vTile;
        out vec4 outColor;
        void main() {
            vec3 color = texture(uTexture, vUv).rgb;
            float edge = min(min(vLocal.x, 1.0 - vLocal.x), min(vLocal.y, 1.0 - vLocal.y));
            float interior = smoothstep(0.012, 0.044, edge);
            color *= mix(0.48, 1.0, interior);
            if (abs(vTile - uHovered) < 0.25) {
                color = mix(color, vec3(0.72, 0.86, 0.79), 0.22);
                color += (1.0 - interior) * vec3(0.18, 0.34, 0.27);
            }
            outColor = vec4(color, 1.0);
        }
    `;

    function modulo(value, modulus = TAU) {
        return ((value % modulus) + modulus) % modulus;
    }

    function clamp(value, minimum, maximum) {
        return Math.min(maximum, Math.max(minimum, value));
    }

    function compileShader(type, source) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            const message = gl.getShaderInfoLog(shader);
            gl.deleteShader(shader);
            throw new Error(message || "Shader compilation failed");
        }
        return shader;
    }

    function createProgram() {
        const nextProgram = gl.createProgram();
        const vertexShader = compileShader(gl.VERTEX_SHADER, vertexShaderSource);
        const fragmentShader = compileShader(gl.FRAGMENT_SHADER, fragmentShaderSource);
        gl.attachShader(nextProgram, vertexShader);
        gl.attachShader(nextProgram, fragmentShader);
        gl.linkProgram(nextProgram);
        gl.deleteShader(vertexShader);
        gl.deleteShader(fragmentShader);
        if (!gl.getProgramParameter(nextProgram, gl.LINK_STATUS)) {
            throw new Error(gl.getProgramInfoLog(nextProgram) || "Shader linking failed");
        }
        return nextProgram;
    }

    function greatestCommonDivisor(a, b) {
        while (b) [a, b] = [b, a % b];
        return a;
    }

    function createPlacementOrder(itemCount, placementCount) {
        if (itemCount < 1) return [];
        let step = Math.min(13, Math.max(1, itemCount - 1));
        while (greatestCommonDivisor(step, itemCount) !== 1) step += 1;
        const order = new Array(placementCount);
        for (let placement = 0; placement < placementCount; placement += 1) {
            order[placement] = (placement * step) % itemCount;
        }
        return order;
    }

    function createMesh(textureSpec) {
        const surfaceColumns = config.surface.columns;
        const surfaceRows = config.surface.rows;
        const atlasColumns = config.atlas.columns;
        const atlasRows = config.atlas.rows;
        const subdivisionsU = 3;
        const subdivisionsV = 8;
        const positions = [];
        const uvs = [];
        const locals = [];
        const tileIds = [];
        const indices = [];
        const insetU = 0.55 / textureSpec.width;
        const insetV = 0.55 / textureSpec.height;

        surfaceRowColumns = Array.isArray(config.surface.rowColumns)
            ? config.surface.rowColumns
            : new Array(surfaceRows).fill(surfaceColumns);
        surfaceRowOffsets = [];
        surfaceCells = [];
        let offset = 0;
        surfaceRowColumns.forEach((columnsInRow, row) => {
            surfaceRowOffsets[row] = offset;
            for (let column = 0; column < columnsInRow; column += 1) {
                surfaceCells.push({ row, column, columnsInRow });
            }
            offset += columnsInRow;
        });
        if (surfaceCells.length !== manifest.count) {
            throw new Error("The variable torus bands do not match the artwork count");
        }

        placementOrder = createPlacementOrder(manifest.count, surfaceCells.length);
        placementByItem = new Array(manifest.count);
        placementOrder.forEach((item, placement) => {
            if (placementByItem[item] === undefined) placementByItem[item] = placement;
        });

        for (let placement = 0; placement < placementOrder.length; placement += 1) {
            const item = placementOrder[placement];
            const { row, column, columnsInRow } = surfaceCells[placement];
            const u0 = column / columnsInRow * TAU;
            const u1 = (column + 1) / columnsInRow * TAU;
            const v0 = row / surfaceRows * TAU;
            const v1 = (row + 1) / surfaceRows * TAU;
            const atlasColumn = item % atlasColumns;
            const atlasRow = Math.floor(item / atlasColumns);
            const textureLeft = atlasColumn / atlasColumns + insetU;
            const textureRight = (atlasColumn + 1) / atlasColumns - insetU;
            const textureTop = 1 - atlasRow / atlasRows - insetV;
            const textureBottom = 1 - (atlasRow + 1) / atlasRows + insetV;
            const base = positions.length / 3;

            for (let yStep = 0; yStep <= subdivisionsV; yStep += 1) {
                const localY = yStep / subdivisionsV;
                const v = v0 + (v1 - v0) * localY;
                const cosV = Math.cos(v);
                const sinV = Math.sin(v);
                for (let xStep = 0; xStep <= subdivisionsU; xStep += 1) {
                    const localX = xStep / subdivisionsU;
                    const u = u0 + (u1 - u0) * localX;
                    const radial = majorRadius + minorRadius * cosV;
                    positions.push(radial * Math.cos(u), minorRadius * sinV, radial * Math.sin(u));
                    uvs.push(
                        textureLeft + (textureRight - textureLeft) * localX,
                        textureBottom + (textureTop - textureBottom) * localY
                    );
                    locals.push(localX, localY);
                    tileIds.push(item);
                }
            }

            const rowStride = subdivisionsU + 1;
            for (let yStep = 0; yStep < subdivisionsV; yStep += 1) {
                for (let xStep = 0; xStep < subdivisionsU; xStep += 1) {
                    const a = base + yStep * rowStride + xStep;
                    const b = a + 1;
                    const c = a + rowStride;
                    const d = c + 1;
                    indices.push(a, b, c, b, d, c);
                }
            }
        }

        vertexArray = gl.createVertexArray();
        gl.bindVertexArray(vertexArray);

        function attribute(name, values, size) {
            const buffer = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(values), gl.STATIC_DRAW);
            const location = gl.getAttribLocation(program, name);
            gl.enableVertexAttribArray(location);
            gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
        }

        attribute("aPosition", positions, 3);
        attribute("aUv", uvs, 2);
        attribute("aLocal", locals, 2);
        attribute("aTile", tileIds, 1);

        const indexBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
        indexCount = indices.length;
        gl.bindVertexArray(null);
    }

    function loadTexture(textureSpec) {
        return new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => {
                try {
                    const texture = gl.createTexture();
                    gl.bindTexture(gl.TEXTURE_2D, texture);
                    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
                    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                    const anisotropy = gl.getExtension("EXT_texture_filter_anisotropic");
                    if (anisotropy) {
                        const maximum = gl.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
                        gl.texParameterf(gl.TEXTURE_2D, anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, maximum));
                    }
                    const textureError = gl.getError();
                    if (textureError !== gl.NO_ERROR) {
                        gl.deleteTexture(texture);
                        throw new Error(`WebGL rejected ${textureSpec.filename} (error ${textureError})`);
                    }
                    resolve(texture);
                } catch (error) {
                    reject(error);
                }
            };
            image.onerror = () => reject(new Error(`Could not load ${textureSpec.filename}`));
            image.src = textureSpec.filename;
        });
    }

    async function fetchJson(path) {
        const response = await fetch(path, { cache: "no-store" });
        if (!response.ok) throw new Error(`${path} request failed: ${response.status}`);
        return response.json();
    }

    async function loadAtlasData() {
        for (let attempt = 0; attempt < 2; attempt += 1) {
            const [nextManifest, nextConfig] = await Promise.all([
                fetchJson("../atlas/manifest.json"),
                fetchJson("torus-config.json"),
            ]);
            if (nextManifest.count === nextConfig.count) return [nextManifest, nextConfig];
            if (attempt === 0) {
                await new Promise((resolve) => setTimeout(resolve, 350));
            }
        }
        throw new Error("The image and torus manifests disagree after a fresh reload");
    }

    function perspective(out, fieldOfView, aspect, near, far) {
        const scale = 1 / Math.tan(fieldOfView / 2);
        out.fill(0);
        out[0] = scale / aspect;
        out[5] = scale;
        out[10] = (far + near) / (near - far);
        out[11] = -1;
        out[14] = 2 * far * near / (near - far);
    }

    function lookAt(out, eye, center, up) {
        let zx = eye[0] - center[0];
        let zy = eye[1] - center[1];
        let zz = eye[2] - center[2];
        let length = Math.hypot(zx, zy, zz) || 1;
        zx /= length; zy /= length; zz /= length;
        let xx = up[1] * zz - up[2] * zy;
        let xy = up[2] * zx - up[0] * zz;
        let xz = up[0] * zy - up[1] * zx;
        length = Math.hypot(xx, xy, xz) || 1;
        xx /= length; xy /= length; xz /= length;
        const yx = zy * xz - zz * xy;
        const yy = zz * xx - zx * xz;
        const yz = zx * xy - zy * xx;
        out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
        out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
        out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
        out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
        out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
        out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
        out[15] = 1;
    }

    function cameraFrame() {
        const cosU = Math.cos(ringAngle);
        const sinU = Math.sin(ringAngle);
        const cosV = Math.cos(gazeAngle);
        const sinV = Math.sin(gazeAngle);
        const radial = [cosU, 0, sinU];
        const eye = [majorRadius * cosU, 0, majorRadius * sinU];
        const forward = [-cosV * cosU, sinV, -cosV * sinU];
        const right = [-sinU, 0, cosU];
        const up = [-sinV * cosU, -cosV, -sinV * sinU];
        return { eye, forward, right, up, radial };
    }

    function resize() {
        const ratio = Math.min(1.75, window.devicePixelRatio || 1);
        const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
        const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
        }
        gl.viewport(0, 0, width, height);
    }

    function updateOrientationUi() {
        const normalizedRing = modulo(ringAngle);
        const normalizedGaze = modulo(gazeAngle);
        const normalizedTube = modulo(tubeRotation);
        canvas.dataset.fov = fov.toFixed(2);
        canvas.dataset.ringAngle = normalizedRing.toFixed(5);
        canvas.dataset.gazeAngle = normalizedGaze.toFixed(5);
        canvas.dataset.tubeRotation = normalizedTube.toFixed(5);
        ringMarker.style.transform = `translate(-50%, -50%) rotate(${normalizedRing}rad) translateY(-12px)`;
        tubeMarker.style.transform = `translate(-50%, -50%) rotate(${normalizedTube}rad) translateY(-12px)`;
        const visibleTubeAngle = modulo(Math.PI - gazeAngle - tubeRotation);
        const tubeCell = Math.floor(visibleTubeAngle / TAU * config.surface.rows) + 1;
        const ringColumns = surfaceRowColumns[tubeCell - 1] || config.surface.columns;
        const ringCell = Math.floor(normalizedRing / TAU * ringColumns) + 1;
        positionReadout.textContent = `${String(ringCell).padStart(2, "0")} / ${ringColumns} · ${String(tubeCell).padStart(2, "0")} / ${config.surface.rows} · ${Math.round(fov)}°`;
    }

    function render() {
        resize();
        ringAngle = modulo(ringAngle);
        gazeAngle = modulo(gazeAngle);
        tubeRotation = modulo(tubeRotation);
        if (hoverPoint) setHover(itemAtPoint(hoverPoint.x, hoverPoint.y));
        const frame = cameraFrame();
        const center = [
            frame.eye[0] + frame.forward[0],
            frame.eye[1] + frame.forward[1],
            frame.eye[2] + frame.forward[2],
        ];
        perspective(projection, fov * Math.PI / 180, canvas.width / canvas.height, 0.025, 60);
        lookAt(view, frame.eye, center, frame.up);

        gl.clearColor(0.025, 0.035, 0.03, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.useProgram(program);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, atlasTexture);
        gl.uniformMatrix4fv(projectionLocation, false, projection);
        gl.uniformMatrix4fv(viewLocation, false, view);
        gl.uniform1f(tubeRotationLocation, tubeRotation);
        gl.uniform1f(majorRadiusLocation, majorRadius);
        gl.uniform1f(hoveredLocation, hoveredItem);
        gl.bindVertexArray(vertexArray);
        gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_SHORT, 0);
        updateOrientationUi();
    }

    function scheduleRender() {
        if (!program || renderFrame) return;
        renderFrame = requestAnimationFrame(() => {
            renderFrame = 0;
            render();
        });
    }

    function rayForPoint(clientX, clientY) {
        const rect = canvas.getBoundingClientRect();
        const ndcX = (clientX - rect.left) / rect.width * 2 - 1;
        const ndcY = 1 - (clientY - rect.top) / rect.height * 2;
        const aspect = rect.width / rect.height;
        const tangent = Math.tan(fov * Math.PI / 360);
        const frame = cameraFrame();
        const direction = [
            frame.forward[0] + frame.right[0] * ndcX * aspect * tangent + frame.up[0] * ndcY * tangent,
            frame.forward[1] + frame.right[1] * ndcX * aspect * tangent + frame.up[1] * ndcY * tangent,
            frame.forward[2] + frame.right[2] * ndcX * aspect * tangent + frame.up[2] * ndcY * tangent,
        ];
        const length = Math.hypot(...direction);
        direction[0] /= length; direction[1] /= length; direction[2] /= length;
        return { origin: frame.eye, direction };
    }

    function torusImplicit(point) {
        const radialDistance = Math.hypot(point[0], point[2]);
        const tubeDistance = radialDistance - majorRadius;
        return tubeDistance * tubeDistance + point[1] * point[1] - minorRadius * minorRadius;
    }

    function pointAlongRay(ray, distance) {
        return [
            ray.origin[0] + ray.direction[0] * distance,
            ray.origin[1] + ray.direction[1] * distance,
            ray.origin[2] + ray.direction[2] * distance,
        ];
    }

    function intersectTorus(ray) {
        let low = 0;
        let high = 0.04;
        while (high < 64 && torusImplicit(pointAlongRay(ray, high)) < 0) high *= 1.7;
        if (high >= 64 && torusImplicit(pointAlongRay(ray, high)) < 0) return null;
        for (let iteration = 0; iteration < 36; iteration += 1) {
            const middle = (low + high) / 2;
            if (torusImplicit(pointAlongRay(ray, middle)) < 0) low = middle;
            else high = middle;
        }
        return pointAlongRay(ray, high);
    }

    function itemAtPoint(clientX, clientY) {
        const hit = intersectTorus(rayForPoint(clientX, clientY));
        if (!hit) return -1;
        const u = modulo(Math.atan2(hit[2], hit[0]));
        const radialDistance = Math.hypot(hit[0], hit[2]);
        const surfaceV = Math.atan2(hit[1], radialDistance - majorRadius);
        const v = modulo(surfaceV - tubeRotation);
        const row = Math.min(config.surface.rows - 1, Math.floor(v / TAU * config.surface.rows));
        const columnsInRow = surfaceRowColumns[row];
        const column = Math.min(columnsInRow - 1, Math.floor(u / TAU * columnsInRow));
        return placementOrder[surfaceRowOffsets[row] + column] ?? -1;
    }

    function setHover(itemIndex) {
        if (hoveredItem === itemIndex) return;
        hoveredItem = itemIndex;
        scheduleRender();
        if (itemIndex < 0 || !manifest.images[itemIndex]) {
            hoverCard.classList.remove("is-visible");
            hoverCard.setAttribute("aria-hidden", "true");
            canvas.classList.remove("has-hover");
            return;
        }
        const item = manifest.images[itemIndex];
        hoverNumber.textContent = item.id;
        hoverTitle.textContent = item.title;
        hoverCollection.textContent = item.collection;
        hoverCard.classList.add("is-visible");
        hoverCard.setAttribute("aria-hidden", "false");
        canvas.classList.add("has-hover");
    }

    function rememberView(item) {
        const link = document.getElementById("swap-view");
        link.href = "../atlas/?at=" + encodeURIComponent(item.id);
        link.title = "See artwork " + item.id + " on the flat map";
    }

    function openDetails(itemIndex, updateHash = true) {
        const item = manifest.images[itemIndex];
        if (!item) return;
        activeItem = itemIndex;
        rememberView(item);
        gestureHint.classList.add("is-hidden");
        detailImage.removeAttribute("src");
        detailImage.src = `../atlas/images/${item.webFilename}`;
        detailImage.alt = item.title;
        detailNumber.textContent = `Artwork ${item.id}`;
        detailCollection.textContent = item.collection;
        detailSource.textContent = item.source;
        detailTitle.textContent = item.title;
        detailPrompt.textContent = item.prompt;
        details.classList.add("is-open");
        details.setAttribute("aria-hidden", "false");
        details.inert = false;
        document.querySelector(".detail-scroll").scrollTop = 0;
        document.title = `${item.title} · Inside the Torus`;
        AtlasGuess.open(item);
        if (updateHash) history.replaceState(null, "", `#${item.id}`);
        document.getElementById("detail-close").focus({ preventScroll: true });
    }

    function closeDetails(updateHash = true) {
        if (!details.classList.contains("is-open")) return;
        details.classList.remove("is-open");
        AtlasGuess.clear();
        details.setAttribute("aria-hidden", "true");
        details.inert = true;
        detailImage.removeAttribute("src");
        activeItem = null;
        document.title = "Learning Atlas · Inside the Torus";
        if (updateHash) history.replaceState(null, "", location.pathname + location.search);
        canvas.focus({ preventScroll: true });
    }

    function focusItem(itemIndex) {
        const placement = placementByItem[itemIndex];
        if (placement === undefined) return;
        const { row, column, columnsInRow } = surfaceCells[placement];
        ringAngle = (column + 0.5) / columnsInRow * TAU;
        gazeAngle = 0;
        tubeRotation = modulo(Math.PI - (row + 0.5) / config.surface.rows * TAU);
        scheduleRender();
    }

    function stopInertia() {
        if (inertiaFrame) cancelAnimationFrame(inertiaFrame);
        inertiaFrame = 0;
    }

    function startInertia() {
        stopInertia();
        lastInertiaTime = performance.now();
        function step(now) {
            // The first frame can be stamped before the release.
            const elapsed = Math.max(1, Math.min(32, now - lastInertiaTime));
            lastInertiaTime = now;
            velocityRing *= Math.pow(0.86, elapsed / 16.67);
            velocityGaze *= Math.pow(0.86, elapsed / 16.67);
            velocityTubeRotation *= Math.pow(0.86, elapsed / 16.67);
            if (Math.abs(velocityRing) + Math.abs(velocityGaze) + Math.abs(velocityTubeRotation) < 0.00002) {
                inertiaFrame = 0;
                return;
            }
            ringAngle += velocityRing * elapsed;
            gazeAngle += velocityGaze * elapsed;
            tubeRotation += velocityTubeRotation * elapsed;
            scheduleRender();
            inertiaFrame = requestAnimationFrame(step);
        }
        inertiaFrame = requestAnimationFrame(step);
    }

    function pointerDistance(a, b) {
        return Math.hypot(a.x - b.x, a.y - b.y);
    }

    function beginPinch() {
        const pair = [...pointers.values()].slice(0, 2);
        if (pair.length !== 2) return;
        pinch = { distance: Math.max(1, pointerDistance(pair[0], pair[1])), fov };
    }

    canvas.addEventListener("pointerdown", (event) => {
        if (event.button !== undefined && event.button !== 0) return;
        stopInertia();
        hoverPoint = null;
        setHover(-1);
        canvas.focus({ preventScroll: true });
        canvas.setPointerCapture(event.pointerId);
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        drag = {
            x: event.clientX,
            y: event.clientY,
            total: 0,
            lastTime: event.timeStamp,
        };
        velocityRing = 0;
        velocityGaze = 0;
        velocityTubeRotation = 0;
        canvas.classList.add("is-dragging");
        if (pointers.size === 2) beginPinch();
    });

    canvas.addEventListener("pointermove", (event) => {
        const previous = pointers.get(event.pointerId);
        if (!previous) {
            hoverPoint = { x: event.clientX, y: event.clientY };
            setHover(itemAtPoint(event.clientX, event.clientY));
            return;
        }
        const next = { x: event.clientX, y: event.clientY };
        pointers.set(event.pointerId, next);
        if (pointers.size >= 2) {
            if (!pinch) beginPinch();
            const pair = [...pointers.values()].slice(0, 2);
            const distance = Math.max(1, pointerDistance(pair[0], pair[1]));
            fov = clamp(pinch.fov * pinch.distance / distance, MIN_FOV, MAX_FOV);
            drag.total += pointerDistance(previous, next);
            scheduleRender();
            return;
        }
        const dx = next.x - previous.x;
        const dy = next.y - previous.y;
        const now = event.timeStamp;
        const elapsed = Math.max(8, now - drag.lastTime);
        drag.lastTime = now;
        drag.total += Math.hypot(dx, dy);
        const ringDelta = -dx * DRAG_SENSITIVITY;
        const tubeDelta = -dy * DRAG_SENSITIVITY;
        ringAngle += ringDelta;
        velocityRing = ringDelta / elapsed;
        if (event.shiftKey) {
            gazeAngle += tubeDelta;
            velocityGaze = tubeDelta / elapsed;
            velocityTubeRotation = 0;
        } else {
            tubeRotation += tubeDelta;
            velocityTubeRotation = tubeDelta / elapsed;
            velocityGaze = 0;
        }
        scheduleRender();
    });

    function endPointer(event) {
        if (!pointers.has(event.pointerId)) return;
        const wasSingle = pointers.size === 1;
        const total = drag?.total || 0;
        const clientX = event.clientX;
        const clientY = event.clientY;
        pointers.delete(event.pointerId);
        if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
        pinch = null;
        if (pointers.size === 1) {
            const remaining = [...pointers.values()][0];
            drag = { x: remaining.x, y: remaining.y, total: DRAG_THRESHOLD + 1, lastTime: event.timeStamp };
        } else if (pointers.size === 0) {
            canvas.classList.remove("is-dragging");
            if (event.type === "pointerup" && wasSingle && total <= DRAG_THRESHOLD) {
                const itemIndex = itemAtPoint(clientX, clientY);
                if (itemIndex >= 0) openDetails(itemIndex);
            } else if (total > DRAG_THRESHOLD && event.timeStamp - drag.lastTime < 100) {
                startInertia();
            }
            drag = null;
        }
    }

    canvas.addEventListener("pointerup", endPointer);
    canvas.addEventListener("pointercancel", endPointer);
    canvas.addEventListener("dragstart", (event) => event.preventDefault());
    canvas.addEventListener("pointerleave", () => {
        hoverPoint = null;
        if (pointers.size === 0) setHover(-1);
    });

    canvas.addEventListener("wheel", (event) => {
        event.preventDefault();
        if (activeItem !== null) {
            document.querySelector(".detail-scroll").scrollBy(0, event.deltaY);
            return;
        }
        stopInertia();
        // Trackpad pinches arrive as ctrl + wheel in much smaller steps.
        const zoom = event.ctrlKey ? clamp(event.deltaY, -25, 25) * 0.01 : event.deltaY * 0.00115;
        fov = clamp(fov * Math.exp(zoom), MIN_FOV, MAX_FOV);
        scheduleRender();
    }, { passive: false });

    canvas.addEventListener("dblclick", (event) => {
        event.preventDefault();
        fov = clamp(fov * 0.72, MIN_FOV, MAX_FOV);
        scheduleRender();
    });

    document.getElementById("zoom-in").addEventListener("click", () => {
        fov = clamp(fov * 0.78, MIN_FOV, MAX_FOV);
        scheduleRender();
    });
    document.getElementById("zoom-out").addEventListener("click", () => {
        fov = clamp(fov / 0.78, MIN_FOV, MAX_FOV);
        scheduleRender();
    });
    document.getElementById("reset-view").addEventListener("click", () => {
        stopInertia();
        ringAngle = Math.PI / config.surface.columns;
        gazeAngle = 0;
        tubeRotation = 0;
        fov = MAX_FOV;
        scheduleRender();
    });

    document.getElementById("detail-close").addEventListener("click", () => closeDetails());
    document.getElementById("guess-toggle").addEventListener("change", () => gestureHint.classList.add("is-hidden"));
    copyPrompt.addEventListener("click", async () => {
        if (activeItem === null) return;
        try {
            await navigator.clipboard.writeText(manifest.images[activeItem].prompt);
            copyPrompt.textContent = "copied";
        } catch {
            const range = document.createRange();
            range.selectNodeContents(detailPrompt);
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(range);
            copyPrompt.textContent = "selected";
        }
        clearTimeout(copyTimer);
        copyTimer = setTimeout(() => { copyPrompt.textContent = "copy"; }, 1400);
    });

    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
            closeDetails();
            return;
        }
        if (details.classList.contains("is-open")) return;
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            event.preventDefault();
            ringAngle += (event.key === "ArrowLeft" ? -1 : 1) * TAU / config.surface.columns;
            scheduleRender();
        } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            const delta = (event.key === "ArrowUp" ? -1 : 1) * TAU / config.surface.rows / 3;
            if (event.shiftKey) gazeAngle += delta;
            else tubeRotation += delta;
            scheduleRender();
        } else if (event.key === "+" || event.key === "=") {
            event.preventDefault();
            fov = clamp(fov * 0.82, MIN_FOV, MAX_FOV);
            scheduleRender();
        } else if (event.key === "-" || event.key === "_") {
            event.preventDefault();
            fov = clamp(fov / 0.82, MIN_FOV, MAX_FOV);
            scheduleRender();
        } else if (event.key === "0") {
            event.preventDefault();
            stopInertia();
            ringAngle = Math.PI / config.surface.columns;
            gazeAngle = 0;
            tubeRotation = 0;
            fov = MAX_FOV;
            scheduleRender();
        }
    });

    window.addEventListener("hashchange", () => {
        const value = location.hash.slice(1);
        const itemIndex = manifest.images.findIndex((item) => item.id === value || item.number === Number(value));
        if (itemIndex >= 0) {
            focusItem(itemIndex);
            openDetails(itemIndex, false);
        } else {
            closeDetails(false);
        }
    });

    window.addEventListener("blur", () => {
        pointers.clear();
        drag = null;
        pinch = null;
        canvas.classList.remove("is-dragging");
    });

    window.addEventListener("resize", scheduleRender);

    canvas.addEventListener("webglcontextlost", (event) => {
        event.preventDefault();
        loading.classList.remove("is-hidden");
        loading.classList.add("is-error");
        loadingText.textContent = "the torus lost its rendering context · reload to return";
    });

    loadAtlasData()
        .then(async ([nextManifest, nextConfig]) => {
            manifest = nextManifest;
            config = nextConfig;
            majorRadius = config.surface.majorRadius ?? majorRadius;
            minorRadius = config.surface.minorRadius ?? minorRadius;
            document.getElementById("artwork-count").textContent = String(manifest.count);
            program = createProgram();
            projectionLocation = gl.getUniformLocation(program, "uProjection");
            viewLocation = gl.getUniformLocation(program, "uView");
            tubeRotationLocation = gl.getUniformLocation(program, "uTubeRotation");
            majorRadiusLocation = gl.getUniformLocation(program, "uMajorRadius");
            hoveredLocation = gl.getUniformLocation(program, "uHovered");
            const maximumTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
            const compatible = config.textures.filter((texture) => texture.width <= maximumTextureSize && texture.height <= maximumTextureSize);
            const minimumTextureSize = Math.min(...config.textures.map((texture) => texture.width));
            if (!compatible.length) throw new Error(`This GPU supports ${maximumTextureSize}px textures; ${minimumTextureSize}px is required`);
            const preferred = compatible.filter((texture) => texture.width <= 5120);
            const textureSpec = preferred[preferred.length - 1] || compatible[0];
            loadingText.textContent = `assembling ${manifest.count} images · ${textureSpec.width}px texture`;
            atlasTexture = await loadTexture(textureSpec);
            canvas.dataset.texture = textureSpec.filename;
            createMesh(textureSpec);
            gl.enable(gl.DEPTH_TEST);
            gl.depthFunc(gl.LEQUAL);
            gl.disable(gl.CULL_FACE);
            ringAngle = Math.PI / config.surface.columns;
            gazeAngle = 0;
            tubeRotation = 0;

            const hashValue = location.hash.slice(1);
            const requestedIndex = manifest.images.findIndex(
                (item) => item.id === hashValue || item.number === Number(hashValue)
            );
            if (requestedIndex >= 0) {
                focusItem(requestedIndex);
                openDetails(requestedIndex, false);
            } else {
                const at = new URLSearchParams(location.search).get("at");
                const index = manifest.images.findIndex(item => item.id === at);
                if (index >= 0) {
                    focusItem(index);
                    rememberView(manifest.images[index]);
                }
            }

            requestAnimationFrame(() => {
                render();
                loading.classList.add("is-hidden");
            });
        })
        .catch((error) => {
            console.error(error);
            loading.classList.add("is-error");
            const servedFromTorusFolder = (
                error.message.includes("../atlas/manifest.json")
                && (location.pathname === "/" || location.pathname === "/index.html")
            );
            loadingText.textContent = servedFromTorusFolder
                ? "the atlas is outside this server root · serve the parent website folder and open /atlas-torus/"
                : `the torus could not be assembled · ${error.message}`;
        });
})();
