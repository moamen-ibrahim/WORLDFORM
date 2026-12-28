// ==================================================
// WORLDFORM — COSMIC WARP INTRO
// Canvas starfield + cinematic universe transition
// ==================================================

const intro = document.getElementById("space-intro");
const starCanvas = document.getElementById("space-intro-starfield");

const enterButton = document.getElementById("space-intro-enter");
const skipButton = document.getElementById("space-intro-skip");

const INTRO_STORAGE_KEY = "worldform-cosmic-warp-seen-v3";

const ENTER_DURATION = 1250;
const SKIP_DURATION = 750;

let isFinishing = false;
let animationFrame = null;
let lastFrameTime = 0;

let canvasContext = null;
let stars = [];

let canvasWidth = 0;
let canvasHeight = 0;
let pixelRatio = 1;

let isWarping = false;
let warpProgress = 0;

let isPageVisible = !document.hidden;


// ==================================================
// INITIALIZATION
// ==================================================

if (intro && starCanvas && enterButton && skipButton) {

    const motionPreference = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
    );

    const prefersReducedMotion = motionPreference.matches;

    let hasSeenIntro = false;

    try {
        hasSeenIntro =
            sessionStorage.getItem(INTRO_STORAGE_KEY) === "true";
    } catch (error) {
        console.info(
            "WORLDFORM intro will use the current page only."
        );
    }


    // Add ?intro=1 to replay the intro manually.
    const forceReplay =
        new URLSearchParams(window.location.search).get("intro") === "1";


    // ==================================================
    // STORAGE
    // ==================================================

    function rememberIntro() {
        try {
            sessionStorage.setItem(INTRO_STORAGE_KEY, "true");
        } catch (error) {
            // Intro remains functional without session storage.
        }
    }


    // ==================================================
    // CANVAS SETUP
    // ==================================================

    function getStarCount() {

        const width = window.innerWidth;

        if (width < 480) {
            return 42;
        }

        if (width < 900) {
            return 65;
        }

        const hardwareThreads = navigator.hardwareConcurrency || 4;

        return hardwareThreads <= 4 ? 85 : 115;
    }


    function createStar() {

        const x = Math.random() * canvasWidth;
        const y = Math.random() * canvasHeight;

        const depth = Math.random();

        return {
            x,
            y,

            previousX: x,
            previousY: y,

            depth,

            size: 0.45 + depth * 1.15,

            opacity: 0.3 + Math.random() * 0.7,

            driftX: (Math.random() - 0.5) * 8,
            driftY: (Math.random() - 0.5) * 8
        };
    }


    function resizeStarfield() {

        if (!canvasContext) return;

        const width = window.innerWidth;
        const height = window.innerHeight;

        pixelRatio = Math.min(
            window.devicePixelRatio || 1,
            1.5
        );

        canvasWidth = width;
        canvasHeight = height;

        starCanvas.width = Math.round(width * pixelRatio);
        starCanvas.height = Math.round(height * pixelRatio);

        starCanvas.style.width = `${width}px`;
        starCanvas.style.height = `${height}px`;

        canvasContext.setTransform(
            pixelRatio,
            0,
            0,
            pixelRatio,
            0,
            0
        );

        const starCount = getStarCount();

        stars = Array.from(
            { length: starCount },
            createStar
        );

        if (prefersReducedMotion) {
            drawStaticStarfield();
        }
    }


    // ==================================================
    // STATIC STARFIELD
    // Used when reduced motion is enabled.
    // ==================================================

    function drawStaticStarfield() {

        if (!canvasContext) return;

        canvasContext.clearRect(
            0,
            0,
            canvasWidth,
            canvasHeight
        );

        stars.forEach((star) => {

            canvasContext.globalAlpha = star.opacity;

            canvasContext.fillStyle = "#DDF5FF";

            canvasContext.beginPath();

            canvasContext.arc(
                star.x,
                star.y,
                star.size,
                0,
                Math.PI * 2
            );

            canvasContext.fill();

        });

        canvasContext.globalAlpha = 1;
    }


    // ==================================================
    // STARFIELD ANIMATION
    // ==================================================

    function animateStarfield(timestamp) {

        if (!isPageVisible || prefersReducedMotion) {
            animationFrame = null;
            return;
        }

        if (!lastFrameTime) {
            lastFrameTime = timestamp;
        }

        const deltaTime = Math.min(
            (timestamp - lastFrameTime) / 1000,
            0.05
        );

        lastFrameTime = timestamp;


        // Gradually increase warp speed.
        if (isWarping) {

            warpProgress = Math.min(
                warpProgress + deltaTime * 1.45,
                1
            );

        }


        canvasContext.clearRect(
            0,
            0,
            canvasWidth,
            canvasHeight
        );


        const centerX = canvasWidth / 2;
        const centerY = canvasHeight / 2;


        stars.forEach((star) => {

            star.previousX = star.x;
            star.previousY = star.y;


            // ------------------------------------------
            // NORMAL SPACE MOVEMENT
            // ------------------------------------------

            if (!isWarping) {

                star.x += star.driftX * deltaTime;
                star.y += star.driftY * deltaTime;

            }


            // ------------------------------------------
            // COSMIC WARP MOVEMENT
            // ------------------------------------------

            else {

                let dx = star.x - centerX;
                let dy = star.y - centerY;

                let distance = Math.hypot(dx, dy);

                if (distance < 2) {

                    const angle = Math.random() * Math.PI * 2;

                    dx = Math.cos(angle);
                    dy = Math.sin(angle);

                    distance = 1;

                }

                const directionX = dx / distance;
                const directionY = dy / distance;

                const speed =
                    (110 + star.depth * 950) * warpProgress;

                star.x += directionX * speed * deltaTime;
                star.y += directionY * speed * deltaTime;

            }


            // ------------------------------------------
            // NORMAL STAR RESET
            // ------------------------------------------

            if (!isWarping) {

                if (star.x < -10) {
                    star.x = canvasWidth + 10;
                }

                if (star.x > canvasWidth + 10) {
                    star.x = -10;
                }

                if (star.y < -10) {
                    star.y = canvasHeight + 10;
                }

                if (star.y > canvasHeight + 10) {
                    star.y = -10;
                }

            }


            // ------------------------------------------
            // WARP STAR RESET
            // ------------------------------------------

            else {

                const outsideScreen =
                    star.x < -80 ||
                    star.x > canvasWidth + 80 ||
                    star.y < -80 ||
                    star.y > canvasHeight + 80;

                if (outsideScreen) {

                    const angle = Math.random() * Math.PI * 2;

                    const startDistance = Math.random() * 35;

                    star.x =
                        centerX + Math.cos(angle) * startDistance;

                    star.y =
                        centerY + Math.sin(angle) * startDistance;

                    star.previousX = star.x;
                    star.previousY = star.y;

                }

            }


            // ------------------------------------------
            // DRAW STARS
            // ------------------------------------------

            canvasContext.globalAlpha =
                star.opacity * (0.55 + star.depth * 0.45);

            canvasContext.strokeStyle = "#E5F7FF";

            canvasContext.fillStyle = "#FFFFFF";


            if (isWarping && warpProgress > 0.08) {

                canvasContext.lineWidth =
                    0.5 + star.depth * 1.2;

                canvasContext.beginPath();

                canvasContext.moveTo(
                    star.previousX,
                    star.previousY
                );

                canvasContext.lineTo(
                    star.x,
                    star.y
                );

                canvasContext.stroke();

            } else {

                canvasContext.beginPath();

                canvasContext.arc(
                    star.x,
                    star.y,
                    star.size,
                    0,
                    Math.PI * 2
                );

                canvasContext.fill();

            }

        });


        canvasContext.globalAlpha = 1;

        animationFrame = requestAnimationFrame(
            animateStarfield
        );

    }


    // ==================================================
    // START / STOP STARFIELD
    // ==================================================

    function startStarfield() {

        if (
            prefersReducedMotion ||
            !isPageVisible ||
            animationFrame !== null
        ) {
            return;
        }

        lastFrameTime = 0;

        animationFrame = requestAnimationFrame(
            animateStarfield
        );

    }


    function stopStarfield() {

        if (animationFrame !== null) {

            cancelAnimationFrame(animationFrame);

            animationFrame = null;

        }

    }


    // ==================================================
    // INTRO EXIT
    // ==================================================

    function finishIntro(action) {

        if (isFinishing) return;

        isFinishing = true;

        rememberIntro();

        intro.setAttribute("aria-hidden", "true");

        intro.classList.remove("is-visible");


        if (action === "enter") {

            intro.classList.add("is-entering");

            if (!prefersReducedMotion) {

                isWarping = true;
                warpProgress = 0;

                startStarfield();

            }

        } else {

            intro.classList.add("is-leaving");

            isWarping = false;

        }


        enterButton.disabled = true;
        skipButton.disabled = true;


        const exitDuration = prefersReducedMotion
            ? 50
            : action === "enter"
                ? ENTER_DURATION
                : SKIP_DURATION;


        window.setTimeout(() => {

            stopStarfield();

            intro.hidden = true;

            intro.remove();

            document.documentElement.classList.remove(
                "intro-active"
            );

            document.body.classList.remove(
                "intro-active"
            );


            const brand = document.querySelector(
                ".site-header .brand"
            );

            if (brand) {

                brand.focus({
                    preventScroll: true
                });

            }

        }, exitDuration);

    }


    // ==================================================
    // KEYBOARD ACCESSIBILITY
    // ==================================================

    function handleIntroKeyboard(event) {

        if (event.key === "Escape") {

            event.preventDefault();

            finishIntro("skip");

            return;

        }


        if (event.key !== "Tab") return;


        const firstControl = enterButton;
        const lastControl = skipButton;


        if (
            event.shiftKey &&
            document.activeElement === firstControl
        ) {

            event.preventDefault();

            lastControl.focus();

        } else if (
            !event.shiftKey &&
            document.activeElement === lastControl
        ) {

            event.preventDefault();

            firstControl.focus();

        }

    }


    // ==================================================
    // PAGE VISIBILITY
    // Save resources when the user changes tabs.
    // ==================================================

    function handleVisibilityChange() {

        isPageVisible = !document.hidden;

        if (!isPageVisible) {

            stopStarfield();

            return;

        }

        if (prefersReducedMotion) return;

        startStarfield();

    }


    // ==================================================
    // BUTTON EVENTS
    // ==================================================

    enterButton.addEventListener(
        "click",
        () => finishIntro("enter")
    );

    skipButton.addEventListener(
        "click",
        () => finishIntro("skip")
    );

    intro.addEventListener(
        "keydown",
        handleIntroKeyboard
    );

    document.addEventListener(
        "visibilitychange",
        handleVisibilityChange
    );


    // ==================================================
    // OPEN INTRO
    // ==================================================

    if (hasSeenIntro && !forceReplay) {

        intro.hidden = true;

        intro.setAttribute("aria-hidden", "true");

    } else {

        intro.hidden = false;

        intro.setAttribute("aria-hidden", "false");


        // Lock scrolling while the intro is active.
        document.documentElement.classList.add(
            "intro-active"
        );

        document.body.classList.add(
            "intro-active"
        );


        // Prepare the canvas.
        canvasContext = starCanvas.getContext("2d", {
            alpha: true
        });


        if (canvasContext) {

            resizeStarfield();

            if (!prefersReducedMotion) {

                startStarfield();

            }

        }


        // Reveal the intro after the browser has painted it.
        window.requestAnimationFrame(() => {

            intro.classList.add("is-visible");

            enterButton.focus({
                preventScroll: true
            });

        });


        // Keep the starfield responsive.
        window.addEventListener(
            "resize",
            resizeStarfield,
            { passive: true }
        );

    }

}