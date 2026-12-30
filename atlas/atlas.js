(() => {
    "use strict";

    const TILE_WIDTH = 640;
    const TILE_HEIGHT = 427;
    let cols = 8;
    let rows = 6;
    let worldWidth = cols * TILE_WIDTH;
    let worldHeight = rows * TILE_HEIGHT;

    const viewport = document.getElementById("viewport");
    const world = document.getElementById("world");
    const tiles = document.getElementById("tiles");
    const loading = document.getElementById("loading");
    const loadingText = document.getElementById("loading-text");
    const gestureHint = document.getElementById("gesture-hint");
    const details = document.getElementById("details");
    const detailImage = document.getElementById("detail-image");
    const detailNumber = document.getElementById("detail-number");
    const detailCollection = document.getElementById("detail-collection");
    const detailSource = document.getElementById("detail-source");
    const detailTitle = document.getElementById("detail-title");
    const detailPrompt = document.getElementById("detail-prompt");
    const copyPrompt = document.getElementById("copy-prompt");
    const atlasInstructions = document.getElementById("atlas-instructions");
    const curationToggle = document.getElementById("curation-toggle");
    const curationPanel = document.getElementById("curation-panel");
    const curationCount = document.getElementById("curation-count");
    const curationPrompt = document.getElementById("curation-prompt");
    const copyRemovalList = document.getElementById("copy-removal-list");
    const clearRemovals = document.getElementById("clear-removals");
    const curationStatus = document.getElementById("curation-status");
    const CURATION_STORAGE_KEY = "learning-atlas-removals-v1";

    const pointers = new Map();
    let images = [];
    let activeImage = null;
    let x = 0;
    let y = 0;
    let scale = 1;
    let minScale = 0.15;
    let maxScale = 2.6;
    let dragDistance = 0;
    let suppressClickUntil = 0;
    let velocityX = 0;
    let velocityY = 0;
    let lastMoveTime = 0;
    let inertiaFrame = 0;
    let pinch = null;
    let isCurating = false;
    let selectedRemovals = new Set();
    let lastCuratedItem = null;
    let returnFocus = viewport;
    let copyTimer = 0;

    function loadRemovals() {
        try {
            const saved = JSON.parse(localStorage.getItem(CURATION_STORAGE_KEY));
            if (Array.isArray(saved)) selectedRemovals = new Set(saved.filter((key) => typeof key === "string"));
        } catch {
            // Keep the current selection when storage cannot be read.
        }
    }

    loadRemovals();

    function dismissHint() {
        gestureHint.classList.add("is-hidden");
    }

    function configureWorld(manifest) {
        cols = Number(manifest.grid?.columns) || 8;
        rows = Number(manifest.grid?.rows) || Math.ceil(manifest.count / cols);
        worldWidth = cols * TILE_WIDTH;
        worldHeight = rows * TILE_HEIGHT;
        world.style.width = `${worldWidth}px`;
        world.style.height = `${worldHeight}px`;
        tiles.style.gridTemplateColumns = `repeat(${cols}, ${TILE_WIDTH}px)`;
        tiles.style.gridTemplateRows = `repeat(${rows}, ${TILE_HEIGHT}px)`;
        viewport.setAttribute(
            "aria-label",
            `Pan and zoom through ${manifest.count} generated artworks. Click an image to view its exact prompt.`
        );
    }

    function fitScale() {
        return Math.min(
            viewport.clientWidth / worldWidth,
            viewport.clientHeight / worldHeight
        );
    }

    function updateScaleLimits() {
        minScale = fitScale() * 0.82;
        maxScale = Math.max(2.6, minScale * 12);
    }

    function clampPosition() {
        const viewportWidth = viewport.clientWidth;
        const viewportHeight = viewport.clientHeight;
        const scaledWidth = worldWidth * scale;
        const scaledHeight = worldHeight * scale;

        if (scaledWidth <= viewportWidth) {
            x = (viewportWidth - scaledWidth) / 2;
        } else {
            x = Math.min(0, Math.max(viewportWidth - scaledWidth, x));
        }

        if (scaledHeight <= viewportHeight) {
            y = (viewportHeight - scaledHeight) / 2;
        } else {
            y = Math.min(0, Math.max(viewportHeight - scaledHeight, y));
        }
    }

    function render() {
        world.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
    }

    function setView(nextX, nextY, nextScale = scale) {
        scale = Math.min(maxScale, Math.max(minScale, nextScale));
        x = nextX;
        y = nextY;
        clampPosition();
        render();
    }

    function zoomAt(clientX, clientY, factor) {
        const nextScale = Math.min(maxScale, Math.max(minScale, scale * factor));
        if (Math.abs(nextScale - scale) < 0.0001) return;
        const worldX = (clientX - x) / scale;
        const worldY = (clientY - y) / scale;
        x = clientX - worldX * nextScale;
        y = clientY - worldY * nextScale;
        scale = nextScale;
        clampPosition();
        render();
    }

    function fitWorld() {
        updateScaleLimits();
        const fitted = Math.max(minScale, fitScale() * 0.94);
        scale = fitted;
        x = (viewport.clientWidth - worldWidth * scale) / 2;
        y = (viewport.clientHeight - worldHeight * scale) / 2;
        render();
    }

    function setInitialView() {
        updateScaleLimits();
        const desired = Math.max(
            viewport.clientWidth / (TILE_WIDTH * (viewport.clientWidth < 700 ? 1.25 : 3.25)),
            viewport.clientHeight / (TILE_HEIGHT * (viewport.clientWidth < 700 ? 2.15 : 2.6))
        );
        scale = Math.min(maxScale, Math.max(minScale, desired));
        x = (viewport.clientWidth - worldWidth * scale) / 2;
        y = (viewport.clientHeight - worldHeight * scale) / 2;
        clampPosition();
        render();
    }

    function stopInertia() {
        if (inertiaFrame) cancelAnimationFrame(inertiaFrame);
        inertiaFrame = 0;
    }

    function startInertia() {
        stopInertia();
        let previous = performance.now();

        function step(now) {
            // The first frame can be stamped before the release.
            const dt = Math.max(1, Math.min(32, now - previous));
            previous = now;
            velocityX *= Math.pow(0.91, dt / 16.67);
            velocityY *= Math.pow(0.91, dt / 16.67);

            if (Math.abs(velocityX) + Math.abs(velocityY) < 0.035) {
                inertiaFrame = 0;
                return;
            }

            const beforeX = x;
            const beforeY = y;
            x += velocityX * dt;
            y += velocityY * dt;
            clampPosition();
            if (x === beforeX && y === beforeY) {
                inertiaFrame = 0;
                return;
            }
            render();
            inertiaFrame = requestAnimationFrame(step);
        }

        inertiaFrame = requestAnimationFrame(step);
    }

    function pointDistance(a, b) {
        return Math.hypot(a.x - b.x, a.y - b.y);
    }

    function pointMidpoint(a, b) {
        return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }

    function beginPinch() {
        const pair = [...pointers.values()].slice(0, 2);
        if (pair.length !== 2) return;
        const midpoint = pointMidpoint(pair[0], pair[1]);
        pinch = {
            distance: Math.max(1, pointDistance(pair[0], pair[1])),
            scale,
            worldX: (midpoint.x - x) / scale,
            worldY: (midpoint.y - y) / scale,
        };
    }

    function onPointerDown(event) {
        if (event.button !== undefined && event.button !== 0) return;
        stopInertia();
        viewport.focus({ preventScroll: true });
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        dragDistance = 0;
        velocityX = 0;
        velocityY = 0;
        lastMoveTime = event.timeStamp;
        viewport.classList.add("is-dragging");
        if (pointers.size === 2) beginPinch();
    }

    function onPointerMove(event) {
        const previousPoint = pointers.get(event.pointerId);
        if (!previousPoint) return;
        // The button can be released over the controls before the drag is captured.
        if (event.pointerType === "mouse" && !(event.buttons & 1)) {
            onPointerEnd(event);
            return;
        }
        const nextPoint = { x: event.clientX, y: event.clientY };
        const movement = pointDistance(previousPoint, nextPoint);
        if (dragDistance + movement > 7 && !viewport.hasPointerCapture(event.pointerId)) {
            viewport.setPointerCapture(event.pointerId);
        }
        pointers.set(event.pointerId, nextPoint);

        if (pointers.size >= 2) {
            if (!pinch) beginPinch();
            const pair = [...pointers.values()].slice(0, 2);
            const midpoint = pointMidpoint(pair[0], pair[1]);
            const nextScale = Math.min(
                maxScale,
                Math.max(minScale, pinch.scale * pointDistance(pair[0], pair[1]) / pinch.distance)
            );
            scale = nextScale;
            x = midpoint.x - pinch.worldX * scale;
            y = midpoint.y - pinch.worldY * scale;
            dragDistance += movement;
            clampPosition();
            render();
            return;
        }

        const dx = nextPoint.x - previousPoint.x;
        const dy = nextPoint.y - previousPoint.y;
        const now = event.timeStamp;
        const dt = Math.max(8, now - lastMoveTime);
        lastMoveTime = now;
        dragDistance += Math.hypot(dx, dy);
        x += dx;
        y += dy;
        velocityX = dx / dt;
        velocityY = dy / dt;
        clampPosition();
        render();
    }

    function onPointerEnd(event) {
        if (!pointers.has(event.pointerId)) return;
        pointers.delete(event.pointerId);
        if (viewport.hasPointerCapture(event.pointerId)) {
            viewport.releasePointerCapture(event.pointerId);
        }

        if (dragDistance > 7) suppressClickUntil = performance.now() + 280;

        pinch = null;
        if (pointers.size === 1) {
            const remaining = [...pointers.values()][0];
            remaining.x = remaining.x;
            remaining.y = remaining.y;
            lastMoveTime = event.timeStamp;
        } else if (pointers.size === 0) {
            viewport.classList.remove("is-dragging");
            if (dragDistance > 7 && event.timeStamp - lastMoveTime < 100) startInertia();
        }
    }

    function onFocusIn(event) {
        const tile = event.target.closest(".tile");
        if (!tile || !tile.matches(":focus-visible")) return;
        const rect = tile.getBoundingClientRect();
        if (rect.left >= 0 && rect.top >= 0 && rect.right <= viewport.clientWidth && rect.bottom <= viewport.clientHeight) return;
        stopInertia();
        x += (viewport.clientWidth - rect.left - rect.right) / 2;
        y += (viewport.clientHeight - rect.top - rect.bottom) / 2;
        clampPosition();
        render();
    }

    // Browsers may scroll the clipped field to reveal a tile. Turn that into panning.
    function onScroll() {
        x -= viewport.scrollLeft;
        y -= viewport.scrollTop;
        viewport.scrollLeft = 0;
        viewport.scrollTop = 0;
        clampPosition();
        render();
    }

    function createTile(item) {
        const tile = document.createElement("button");
        tile.type = "button";
        tile.className = "tile";
        tile.setAttribute("role", "listitem");
        tile.setAttribute("aria-label", `Artwork ${item.id}: ${item.title}. Open exact prompt.`);
        tile.dataset.id = item.id;
        tile.dataset.filename = item.webFilename;

        const image = document.createElement("img");
        image.src = `images/${item.webFilename}`;
        image.alt = item.title;
        image.width = item.width;
        image.height = item.height;
        image.loading = "lazy";
        image.decoding = "async";
        image.draggable = false;

        const label = document.createElement("span");
        label.className = "tile-label";
        const number = document.createElement("strong");
        number.textContent = item.id;
        const title = document.createElement("span");
        title.textContent = item.title;
        const action = document.createElement("em");
        action.textContent = "view prompt";
        label.append(number, title, action);
        tile.append(image, label);

        tile.addEventListener("click", (event) => {
            if (performance.now() < suppressClickUntil) return;
            if (isCurating && !event.shiftKey) {
                toggleRemoval(item);
                return;
            }
            openDetails(item);
        });
        return tile;
    }

    function populateTiles(items) {
        const slots = new Array(items.length);
        for (const item of items) {
            const slot = ((item.number - 1) * 13) % items.length;
            slots[slot] = item;
        }
        const fragment = document.createDocumentFragment();
        for (const item of slots) fragment.append(createTile(item));
        tiles.replaceChildren(fragment);
        updateCurationUi();
    }

    function saveRemovals() {
        try {
            localStorage.setItem(CURATION_STORAGE_KEY, JSON.stringify([...selectedRemovals]));
        } catch {
            // Selection still works when a browser blocks persistent storage.
        }
    }

    function updateCurationUi(message = "") {
        const count = selectedRemovals.size;
        curationCount.textContent = `${count} marked for removal`;
        copyRemovalList.disabled = count === 0;
        clearRemovals.disabled = count === 0;
        curationPrompt.disabled = !lastCuratedItem;
        if (message) curationStatus.textContent = message;

        for (const tile of tiles.querySelectorAll(".tile")) {
            const selected = selectedRemovals.has(tile.dataset.filename);
            tile.classList.toggle("is-removal", selected);
            const item = images.find((candidate) => candidate.webFilename === tile.dataset.filename);
            const action = tile.querySelector(".tile-label em");
            if (action) action.textContent = isCurating ? (selected ? "keep instead" : "mark remove") : AtlasGuess.enabled() ? "guess" : "view prompt";
            if (item) {
                tile.querySelector("img").alt = AtlasGuess.enabled() ? "" : item.title;
                tile.setAttribute(
                    "aria-label",
                    AtlasGuess.enabled() ? "Artwork " + item.id + ". Guess the idea." : isCurating
                        ? `Artwork ${item.id}: ${item.title}. ${selected ? "Marked for removal; activate to keep it instead." : "Activate to mark for removal."}`
                        : `Artwork ${item.id}: ${item.title}. Open exact prompt.`
                );
            }
            if (isCurating) tile.setAttribute("aria-pressed", String(selected));
            else tile.removeAttribute("aria-pressed");
        }
    }

    function setCurationMode(enabled) {
        const isTouch = matchMedia("(hover: none) and (pointer: coarse)").matches;
        isCurating = enabled;
        if (enabled) {
            AtlasGuess.setMode(false);
            closeDetails();
        }
        document.body.classList.toggle("is-curating", enabled);
        curationToggle.setAttribute("aria-pressed", String(enabled));
        curationToggle.innerHTML = enabled ? "done" : 'flag<span class="long-label">&nbsp;images</span>';
        curationPanel.classList.toggle("is-open", enabled);
        curationPanel.setAttribute("aria-hidden", String(!enabled));
        if (!enabled) {
            const url = new URL(location.href);
            if (url.searchParams.has("curate")) {
                url.searchParams.delete("curate");
                history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
            }
        }
        atlasInstructions.innerHTML = enabled
            ? `<span id="study-count">${images.length}</span> artworks · ${isTouch ? "tap to mark for removal" : "click to mark for removal · shift-click for prompt"}`
            : `<span id="study-count">${images.length}</span> artworks · click an image for its prompt · drag to travel`;
        updateCurationUi(enabled
            ? (isTouch
                ? "Mark an image, then choose “view last prompt” to read its prompt."
                : "Click images to mark them. Shift-click any image to inspect its prompt.")
            : "When you are done, copy the list and paste it into our chat.");
    }

    function toggleRemoval(item) {
        if (selectedRemovals.has(item.webFilename)) selectedRemovals.delete(item.webFilename);
        else selectedRemovals.add(item.webFilename);
        lastCuratedItem = item;
        saveRemovals();
        updateCurationUi(`${selectedRemovals.has(item.webFilename) ? "Marked" : "Unmarked"} artwork ${item.id}: ${item.title}`);
    }

    function removalPayload() {
        const selected = images
            .filter((item) => selectedRemovals.has(item.webFilename))
            .sort((a, b) => a.number - b.number)
            .map((item) => ({
                webFilename: item.webFilename,
                sourcePath: item.source_path,
                currentId: item.id,
                title: item.title,
                source: item.source,
            }));
        return JSON.stringify({
            schemaVersion: 1,
            type: "learning-atlas-removal-list",
            generatedAt: new Date().toISOString(),
            count: selected.length,
            remove: selected,
        }, null, 2);
    }

    function fallbackCopy(text) {
        const input = document.createElement("textarea");
        input.value = text;
        input.setAttribute("readonly", "");
        input.style.position = "fixed";
        input.style.opacity = "0";
        document.body.append(input);
        input.select();
        const copied = document.execCommand("copy");
        input.remove();
        if (!copied) throw new Error("copy command unavailable");
    }

    async function copyRemovals() {
        if (!selectedRemovals.size) return;
        const payload = removalPayload();
        try {
            if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(payload);
            else fallbackCopy(payload);
            curationStatus.textContent = `Copied ${selectedRemovals.size} removal choice${selectedRemovals.size === 1 ? "" : "s"}. Paste the list into our chat.`;
        } catch {
            try {
                fallbackCopy(payload);
                curationStatus.textContent = `Copied ${selectedRemovals.size} removal choice${selectedRemovals.size === 1 ? "" : "s"}. Paste the list into our chat.`;
            } catch {
                curationStatus.textContent = "Clipboard access was blocked. Try again after allowing clipboard access.";
            }
        }
    }

    function openDetails(item, updateHash = true) {
        activeImage = item;
        rememberView(item);
        returnFocus = document.activeElement?.matches(".tile:focus-visible") ? document.activeElement : viewport;
        dismissHint();
        detailImage.removeAttribute("src");
        detailImage.src = `images/${item.webFilename}`;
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
        document.title = `${item.title} · Learning Atlas`;
        AtlasGuess.open(item);
        if (updateHash) history.replaceState(null, "", `#${item.id}`);
        document.getElementById("detail-close").focus({ preventScroll: true });
    }

    function rememberView(item) {
        const link = document.getElementById("swap-view");
        link.href = "../atlas-torus/?at=" + encodeURIComponent(item.id);
        link.title = "See artwork " + item.id + " inside the torus";
    }

    function closeDetails(updateHash = true) {
        if (!details.classList.contains("is-open")) return;
        details.classList.remove("is-open");
        AtlasGuess.clear();
        details.setAttribute("aria-hidden", "true");
        details.inert = true;
        detailImage.removeAttribute("src");
        activeImage = null;
        document.title = "Learning Atlas · Image Field";
        if (updateHash) history.replaceState(null, "", location.pathname + location.search);
        returnFocus.focus({ preventScroll: true });
    }

    async function copyActivePrompt() {
        if (!activeImage) return;
        try {
            await navigator.clipboard.writeText(activeImage.prompt);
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
    }

    function itemFromHash() {
        const value = location.hash.slice(1);
        return images.find((item) => item.id === value || item.number === Number(value));
    }

    viewport.addEventListener("pointerdown", onPointerDown);
    viewport.addEventListener("pointermove", onPointerMove);
    viewport.addEventListener("pointerup", onPointerEnd);
    viewport.addEventListener("pointercancel", onPointerEnd);
    viewport.addEventListener("dragstart", (event) => event.preventDefault());
    viewport.addEventListener("focusin", onFocusIn);
    viewport.addEventListener("scroll", onScroll);

    viewport.addEventListener("wheel", (event) => {
        event.preventDefault();
        if (activeImage) {
            document.querySelector(".detail-scroll").scrollBy(0, event.deltaY);
            return;
        }
        stopInertia();
        // Trackpad pinches arrive as ctrl + wheel in much smaller steps.
        const zoom = event.ctrlKey
            ? Math.max(-25, Math.min(25, event.deltaY)) * 0.01
            : event.deltaY * 0.00145;
        zoomAt(event.clientX, event.clientY, Math.exp(-zoom));
    }, { passive: false });

    viewport.addEventListener("dblclick", (event) => {
        if (event.target.closest(".tile")) return;
        zoomAt(event.clientX, event.clientY, 1.65);
    });

    document.getElementById("zoom-in").addEventListener("click", () => {
        zoomAt(viewport.clientWidth / 2, viewport.clientHeight / 2, 1.45);
    });

    document.getElementById("zoom-out").addEventListener("click", () => {
        zoomAt(viewport.clientWidth / 2, viewport.clientHeight / 2, 1 / 1.45);
    });

    document.getElementById("fit-world").addEventListener("click", () => {
        stopInertia();
        fitWorld();
    });

    document.getElementById("detail-close").addEventListener("click", () => closeDetails());
    copyPrompt.addEventListener("click", copyActivePrompt);
    curationToggle.addEventListener("click", () => setCurationMode(!isCurating));
    document.getElementById("guess-toggle").addEventListener("change", () => {
        updateCurationUi();
        dismissHint();
    });
    curationPrompt.addEventListener("click", () => {
        if (lastCuratedItem) openDetails(lastCuratedItem);
    });
    copyRemovalList.addEventListener("click", copyRemovals);
    clearRemovals.addEventListener("click", () => {
        selectedRemovals.clear();
        lastCuratedItem = null;
        saveRemovals();
        updateCurationUi("Cleared the removal list. No image files were deleted.");
    });

    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
            if (details.classList.contains("is-open")) closeDetails();
            else if (isCurating) setCurationMode(false);
            return;
        }
        if (details.classList.contains("is-open")) return;
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        const centerX = viewport.clientWidth / 2;
        const centerY = viewport.clientHeight / 2;
        if (event.key === "+" || event.key === "=") {
            event.preventDefault();
            zoomAt(centerX, centerY, 1.35);
        } else if (event.key === "-" || event.key === "_") {
            event.preventDefault();
            zoomAt(centerX, centerY, 1 / 1.35);
        } else if (event.key === "0") {
            event.preventDefault();
            stopInertia();
            fitWorld();
        } else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
            event.preventDefault();
            const amount = event.shiftKey ? 220 : 80;
            if (event.key === "ArrowLeft") x += amount;
            if (event.key === "ArrowRight") x -= amount;
            if (event.key === "ArrowUp") y += amount;
            if (event.key === "ArrowDown") y -= amount;
            clampPosition();
            render();
        }
    });

    window.addEventListener("resize", () => {
        updateScaleLimits();
        scale = Math.max(minScale, Math.min(maxScale, scale));
        clampPosition();
        render();
    });

    window.addEventListener("hashchange", () => {
        const item = itemFromHash();
        if (item) openDetails(item, false);
        else closeDetails(false);
    });

    // Another tab changed the list.
    window.addEventListener("storage", (event) => {
        if (event.key !== CURATION_STORAGE_KEY) return;
        loadRemovals();
        updateCurationUi();
    });

    fetch("manifest.json")
        .then((response) => {
            if (!response.ok) throw new Error(`manifest request failed: ${response.status}`);
            return response.json();
        })
        .then((manifest) => {
            images = manifest.images;
            const availableFilenames = new Set(images.map((item) => item.webFilename));
            selectedRemovals = new Set([...selectedRemovals].filter((filename) => availableFilenames.has(filename)));
            saveRemovals();
            document.getElementById("study-count").textContent = String(manifest.count);
            configureWorld(manifest);
            populateTiles(images);
            setInitialView();

            const requested = itemFromHash();
            const at = new URLSearchParams(location.search).get("at");
            const target = requested || images.find(item => item.id === at);
            if (target) {
                const tile = tiles.querySelector('[data-id="' + CSS.escape(target.id) + '"]');
                const rect = tile.getBoundingClientRect();
                setView(x + (viewport.clientWidth - rect.left - rect.right) / 2,
                        y + (viewport.clientHeight - rect.top - rect.bottom) / 2);
                rememberView(target);
            }
            if (new URLSearchParams(location.search).get("curate") === "1") setCurationMode(true);
            else if (requested) openDetails(requested, false);

            requestAnimationFrame(() => loading.classList.add("is-hidden"));
        })
        .catch((error) => {
            console.error(error);
            loadingText.textContent = "the field could not be assembled";
        });
})();
