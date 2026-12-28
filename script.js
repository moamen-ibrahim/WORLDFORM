// ========================================
// WORLDFORM — JAVASCRIPT
// FINAL POLISH — PART 5: SMART CODE SPLITTING
// ========================================

console.log("WORLDFORM JavaScript is connected!");


// ========================================
// 01. SELECT HTML ELEMENTS
// ========================================

const worldForm = document.getElementById("world-form");
const worldInput = document.getElementById("world-input");
const createButton = document.getElementById("create-button");
const formFeedback = document.getElementById("form-feedback");

const heroSection = document.getElementById("create");
const creationStage = document.getElementById("creation-stage");
const creationTitle = document.getElementById("creation-title");
const creationStatus = document.getElementById("creation-status");
const creationProgress = document.getElementById("creation-progress");

const worldStage = document.getElementById("world-stage");
const worldCanvas = document.getElementById("world-canvas");
const worldTitle = document.getElementById("world-title");
const backToCreate = document.getElementById("back-to-create");

const worldNameOutput = document.getElementById("world-name");
const worldBiomeOutput = document.getElementById("world-biome");
const worldAtmosphereOutput = document.getElementById("world-atmosphere");
const worldIdOutput = document.getElementById("world-id");

const regenerateButton = document.getElementById("regenerate-button");
const downloadButton = document.getElementById("download-button");
const shareButton = document.getElementById("share-button");


const requiredElements = {
    worldForm,
    worldInput,
    createButton,
    formFeedback,
    heroSection,
    creationStage,
    creationTitle,
    creationStatus,
    creationProgress,
    worldStage,
    worldCanvas,
    worldTitle,
    backToCreate,
    worldNameOutput,
    worldBiomeOutput,
    worldAtmosphereOutput,
    worldIdOutput,
    regenerateButton,
    downloadButton,
    shareButton
};


const missingElements = Object.entries(requiredElements)
    .filter(([, element]) => !element)
    .map(([name]) => name);


if (missingElements.length > 0) {

    throw new Error(
        `WORLDFORM is missing required HTML elements: ${missingElements.join(", ")}`
    );

}


// ========================================
// 02. LAZY LOAD THREE.JS ENGINE
// ========================================

// The 3D engine will not be downloaded with the initial page load.

let worldEnginePromise = null;


function getWorldEngine() {

    if (!worldEnginePromise) {

        worldEnginePromise = import("./world3d.js")
            .catch(function(error) {

                // Allow a retry if the first loading attempt fails.

                worldEnginePromise = null;

                throw error;

            });

    }

    return worldEnginePromise;

}


// ========================================
// 03. WORLD DNA OPTIONS
// ========================================

const biomeOptions = [

    "Volcanic Expanse",

    "Frozen Tundra",

    "Ancient Forest",

    "Crystal Desert",

    "Oceanic Abyss",

    "Neon Wasteland"

];


const atmosphereOptions = [

    "Ethereal Mist",

    "Crimson Haze",

    "Starlit Silence",

    "Electric Storm",

    "Golden Twilight",

    "Astral Glow"

];


// ========================================
// 04. WORLD STATE
// ========================================

let currentWorldName = "";

let currentWorldVariant = 0;

let creationTimer = null;

let shareButtonTimeout = null;

let downloadButtonTimeout = null;

let isCreating = false;

let isDownloading = false;

let hasGeneratedWorld = false;


// ========================================
// 05. ACCESSIBILITY HELPERS
// ========================================

function getScrollBehavior() {

    return window.matchMedia(
        "(prefers-reduced-motion: reduce)"
    ).matches

        ? "auto"

        : "smooth";

}


function focusHeading(heading) {

    if (!heading) return;


    if (!heading.hasAttribute("tabindex")) {

        heading.setAttribute("tabindex", "-1");

    }


    heading.focus({

        preventScroll: true

    });

}


function scrollToStage(stage) {

    stage.scrollIntoView({

        behavior: getScrollBehavior(),

        block: "start"

    });

}


function setFeedback(message, isError = false) {

    formFeedback.textContent = message;


    if (isError) {

        worldInput.setAttribute("aria-invalid", "true");

    } else {

        worldInput.removeAttribute("aria-invalid");

    }

}


function updateActionButtons() {

    createButton.disabled = isCreating || isDownloading;


    regenerateButton.disabled =

        isCreating || isDownloading || !hasGeneratedWorld;


    downloadButton.disabled =

        isCreating || isDownloading || !hasGeneratedWorld;


    shareButton.disabled =

        isCreating || isDownloading || !hasGeneratedWorld;

}


// ========================================
// 06. CREATE WORLD SEED
// ========================================

function createSeed(value) {

    let hash = 2166136261;


    for (let i = 0; i < value.length; i++) {

        hash ^= value.charCodeAt(i);

        hash = Math.imul(hash, 16777619);

    }


    return hash >>> 0;

}


// ========================================
// 07. GENERATE WORLD DNA
// ========================================

function generateWorldDNA(worldName, variant = 0) {

    const normalizedName = worldName

        .trim()

        .normalize("NFC")

        .toLowerCase();


    const seed = createSeed(

        `${normalizedName}|${variant}`

    );


    const biomeIndex = createSeed(

        `${normalizedName}|biome|${variant}`

    ) % biomeOptions.length;


    const atmosphereIndex = createSeed(

        `${normalizedName}|atmosphere|${variant}`

    ) % atmosphereOptions.length;


    const worldId =

        `WF-${seed.toString(16).toUpperCase().padStart(8, "0")}`;


    return {

        seed,

        biome: biomeOptions[biomeIndex],

        atmosphere: atmosphereOptions[atmosphereIndex],

        worldId

    };

}


// ========================================
// 08. VALIDATE WORLD NAME
// ========================================

function isValidWorldName(worldName) {

    return (

        typeof worldName === "string" &&

        worldName.length > 0 &&

        worldName.length <= 24 &&

        !/\s/u.test(worldName)

    );

}


// ========================================
// 09. UPDATE WORLD URL
// ========================================

function updateWorldURL(worldName, variant = 0) {

    const url = new URL(window.location.href);


    url.searchParams.set("world", worldName);


    if (variant > 0) {

        url.searchParams.set("variant", String(variant));

    } else {

        url.searchParams.delete("variant");

    }


    window.history.replaceState(

        {},

        "",

        url.pathname + url.search + url.hash

    );

}


// ========================================
// 10. CLEAR WORLD URL
// ========================================

function clearWorldURL() {

    const url = new URL(window.location.href);


    url.searchParams.delete("world");

    url.searchParams.delete("variant");


    window.history.replaceState(

        {},

        "",

        url.pathname + url.search + url.hash

    );

}


// ========================================
// 11. HANDLE WORLD CREATION FAILURE
// ========================================

function handleWorldCreationFailure(error) {

    console.error("World Creation Error:", error);


    if (creationTimer !== null) {

        clearInterval(creationTimer);

        creationTimer = null;

    }


    isCreating = false;

    currentWorldName = "";

    currentWorldVariant = 0;

    hasGeneratedWorld = false;


    clearWorldURL();


    worldStage.hidden = true;

    creationStage.hidden = true;

    heroSection.hidden = false;


    creationProgress.value = 0;

    creationStatus.textContent =

        "World creation could not be completed.";


    setFeedback(

        "We couldn't create this world. Please try again.",

        true

    );


    updateActionButtons();

    scrollToStage(heroSection);


    worldInput.focus({

        preventScroll: true

    });

}


// ========================================
// 12. SHOW GENERATED WORLD
// ========================================

async function showWorld(worldName, variant = 0, options = {}) {

    try {

        // Wait for the engine to load before changing the screen.

        const worldEngine = await getWorldEngine();


        const worldDNA = generateWorldDNA(

            worldName,

            variant

        );


        // Reveal the viewport before initializing WebGL.

        // This ensures the canvas has measurable dimensions.

        heroSection.hidden = true;

        creationStage.hidden = true;

        worldStage.hidden = false;


        // Create the 3D world.

        worldEngine.createWorldScene(worldDNA);


        currentWorldName = worldName;

        currentWorldVariant = variant;

        hasGeneratedWorld = true;

        isCreating = false;


        worldNameOutput.textContent = worldName;

        worldBiomeOutput.textContent = worldDNA.biome;

        worldAtmosphereOutput.textContent = worldDNA.atmosphere;

        worldIdOutput.textContent = worldDNA.worldId;


        updateActionButtons();


        if (options.focus !== false) {

            requestAnimationFrame(function() {

                focusHeading(worldTitle);

            });

        }


        if (options.scroll !== false) {

            scrollToStage(worldStage);

        }


        return true;

    } catch (error) {

        handleWorldCreationFailure(error);

        return false;

    }

}


// ========================================
// 13. START WORLD CREATION
// ========================================

function startWorldCreation(worldName, variant = 0) {

    if (creationTimer !== null) {

        clearInterval(creationTimer);

        creationTimer = null;

    }


    currentWorldName = worldName;

    currentWorldVariant = variant;

    isCreating = true;


    updateWorldURL(worldName, variant);


    heroSection.hidden = true;

    creationStage.hidden = false;

    worldStage.hidden = true;


    creationStatus.textContent = variant > 0

        ? `Generating variation ${variant + 1} of "${worldName}"...`

        : `Preparing "${worldName}"...`;


    creationProgress.value = 0;


    setFeedback("");

    updateActionButtons();


    scrollToStage(creationStage);

    focusHeading(creationTitle);


    // Start downloading the 3D engine in the background.

    // It loads while the creation animation is running.

    getWorldEngine().catch(function(error) {

        console.error("World Engine Loading Error:", error);

    });


    let progress = 0;


    creationTimer = setInterval(async function() {

        progress = Math.min(progress + 5, 100);


        creationProgress.value = progress;


        creationProgress.setAttribute(

            "aria-valuetext",

            `${progress}% complete`

        );


        if (progress >= 100) {

            clearInterval(creationTimer);

            creationTimer = null;


            creationStatus.textContent =

                "Finalizing your universe...";


            await showWorld(

                worldName,

                variant

            );

        }

    }, 100);

}


// ========================================
// 14. HANDLE WORLD FORM
// ========================================

worldForm.addEventListener("submit", function(event) {

    event.preventDefault();


    if (isCreating || isDownloading) {

        return;

    }


    const worldName = worldInput.value.trim();


    if (!isValidWorldName(worldName)) {

        setFeedback(

            "Please enter one valid word (maximum 24 characters).",

            true

        );


        worldInput.focus();

        return;

    }


    setFeedback("");

    startWorldCreation(worldName, 0);

});


worldInput.addEventListener("input", function() {

    if (worldInput.hasAttribute("aria-invalid")) {

        setFeedback("");

    }

});


// ========================================
// 15. REGENERATE WORLD
// ========================================

regenerateButton.addEventListener("click", function() {

    if (

        currentWorldName === "" ||

        !hasGeneratedWorld ||

        isCreating ||

        isDownloading

    ) {

        return;

    }


    const nextVariant = currentWorldVariant + 1;


    startWorldCreation(

        currentWorldName,

        nextVariant

    );

});


// ========================================
// 16. BACK TO CREATE
// ========================================

backToCreate.addEventListener("click", function() {

    if (creationTimer !== null) {

        clearInterval(creationTimer);

        creationTimer = null;

    }


    isCreating = false;


    clearTimeout(downloadButtonTimeout);

    clearTimeout(shareButtonTimeout);


    downloadButton.textContent = "Download Image";

    shareButton.textContent = "Copy World Link";


    clearWorldURL();


    currentWorldName = "";

    currentWorldVariant = 0;

    hasGeneratedWorld = false;


    worldStage.hidden = true;

    creationStage.hidden = true;

    heroSection.hidden = false;


    worldInput.value = "";

    creationProgress.value = 0;

    creationProgress.removeAttribute("aria-valuetext");


    creationStatus.textContent =

        "Preparing your world...";


    setFeedback("");

    updateActionButtons();


    scrollToStage(heroSection);


    requestAnimationFrame(function() {

        worldInput.focus({

            preventScroll: true

        });

    });

});


// ========================================
// 17. RESTORE WORLD AFTER REFRESH
// ========================================

const urlParams = new URLSearchParams(

    window.location.search

);


const savedWorld = urlParams.get("world");

const savedVariantValue = urlParams.get("variant");


let savedVariant = 0;


if (

    savedVariantValue !== null &&

    /^\d+$/.test(savedVariantValue) &&

    Number.isSafeInteger(Number(savedVariantValue))

) {

    savedVariant = Number(savedVariantValue);

}


if (isValidWorldName(savedWorld)) {

    worldInput.value = savedWorld;


    // The engine loads only because the URL requests a world.

    showWorld(savedWorld, savedVariant, {

        focus: false,

        scroll: false

    });

} else if (savedWorld !== null || savedVariantValue !== null) {

    clearWorldURL();

}


// ========================================
// 18. COPY WORLD LINK
// ========================================

shareButton.addEventListener("click", async function() {

    if (!hasGeneratedWorld || isCreating || isDownloading) {

        return;

    }


    const shareURL = window.location.href;


    try {

        if (!navigator.clipboard?.writeText) {

            throw new Error("Clipboard API is unavailable.");

        }


        await navigator.clipboard.writeText(shareURL);

        shareButton.textContent = "Link Copied!";

    } catch (error) {

        console.warn(

            "Automatic link copy was unavailable:",

            error

        );


        const manualCopy = window.prompt(

            "Copy your world link:",

            shareURL

        );


        shareButton.textContent = manualCopy === null

            ? "Copy World Link"

            : "Copy link manually";

    }


    clearTimeout(shareButtonTimeout);


    shareButtonTimeout = setTimeout(function() {

        shareButton.textContent = "Copy World Link";

    }, 2500);

});


// ========================================
// 19. DOWNLOAD WORLD IMAGE
// ========================================

downloadButton.addEventListener("click", async function() {

    if (!hasGeneratedWorld || isCreating || isDownloading) {

        return;

    }


    clearTimeout(downloadButtonTimeout);


    isDownloading = true;

    downloadButton.textContent = "Preparing Image...";


    updateActionButtons();


    try {

        // Reuse the already-loaded engine.

        const worldEngine = await getWorldEngine();


        await worldEngine.downloadWorldImage();


        downloadButton.textContent = "Image Saved!";

    } catch (error) {

        console.error("Image Download Error:", error);

        downloadButton.textContent = "Download Failed";

    } finally {

        isDownloading = false;


        updateActionButtons();


        downloadButtonTimeout = setTimeout(function() {

            downloadButton.textContent = "Download Image";

            updateActionButtons();

        }, 2200);

    }

});


// ========================================
// 20. INITIAL BUTTON STATE
// ========================================

updateActionButtons();