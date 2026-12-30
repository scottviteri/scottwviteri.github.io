// Shared by the flat map and torus. Nothing from the input goes into a URL,
// a request, the clipboard action, or browser storage.
window.AtlasGuess = (() => {
    const details = document.getElementById("details");
    const toggle = document.getElementById("guess-toggle");
    const image = document.getElementById("detail-image");
    const panel = document.createElement("div");
    panel.id = "guess-panel";
    panel.hidden = true;
    panel.innerHTML = `
        <label id="guess-question" for="guess-text">What idea do you see in this picture?</label>
        <input id="guess-text" autocomplete="off" spellcheck="false" maxlength="240" placeholder="Your guess (optional)">
        <div><small>Clears when you close the picture.</small>
        <button type="button" id="guess-reveal">Reveal</button></div>
        <p id="guess-answer" hidden></p>`;
    details.querySelector("figure").after(panel);
    const field = panel.querySelector("input");
    const reveal = panel.querySelector("button");
    const answer = panel.querySelector("p");
    const title = document.getElementById("detail-title");
    let originalTitle = "";
    const enabled = () => toggle.getAttribute("aria-pressed") === "true";

    function clear() {
        panel.hidden = true;
        field.value = answer.textContent = "";
        details.classList.remove("guessing");
        details.setAttribute("aria-labelledby", "detail-title");
    }
    function open(item) {
        clear();
        if (!enabled()) return;
        originalTitle = document.title;
        document.title = "Artwork " + item.id + " · Learning Atlas";
        image.alt = "Artwork " + item.id;
        details.classList.add("guessing");
        details.setAttribute("aria-labelledby", "guess-question");
        panel.hidden = false;
        answer.hidden = true;
    }
    reveal.onclick = () => {
        const guess = field.value.trim();
        clear();
        document.title = originalTitle;
        image.alt = title.textContent;
        if (guess) {
            answer.textContent = "Your guess · " + guess;
            panel.hidden = answer.hidden = false;
        }
        title.tabIndex = -1;
        title.focus({ preventScroll: true });
        title.scrollIntoView({ block: "nearest" });
    };
    field.onkeydown = event => {
        if (event.key === "Enter" && !event.isComposing) {
            event.preventDefault();
            reveal.click();
        }
    };
    function setMode(on) {
        if (details.classList.contains("is-open")) document.getElementById("detail-close").click();
        toggle.setAttribute("aria-pressed", String(on));
        document.body.classList.toggle("guess-mode", on);
        toggle.dispatchEvent(new Event("change"));
    }
    toggle.onclick = () => setMode(!enabled());
    window.addEventListener("pagehide", () => {
        field.value = answer.textContent = "";
        answer.hidden = true;
    });
    return { open, clear, enabled, setMode };
})();
