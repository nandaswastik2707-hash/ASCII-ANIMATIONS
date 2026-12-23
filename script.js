// =====================================================
// ASCII STUDIO
// Video and GIF to ASCII Animation Converter
// =====================================================


// =====================================================
// 1. HTML ELEMENTS
// =====================================================

const upload = document.getElementById("upload");
const format = document.getElementById("format");
const download = document.getElementById("download");

const video = document.getElementById("video");
const gif = document.getElementById("gif");
const ascii = document.getElementById("ascii");

const resolution = document.getElementById("resolution");
const fps = document.getElementById("fps");

const resolutionValue = document.getElementById("resolutionValue");
const fpsValue = document.getElementById("fpsValue");
const uploadZone = document.getElementById("uploadZone");
const fileMeta = document.getElementById("fileMeta");
const placeholder = document.getElementById("previewPlaceholder");
const audioToggle = document.getElementById("audioToggle");
const audioToggleText = document.getElementById("audioToggleText");
const audioHint = document.getElementById("audioHint");


// =====================================================
// 2. GLOBAL VARIABLES
// =====================================================

const characters = "@%#*+=-:. ";

// Character shade compared with its cell (1 = invisible, 0 = black).
const INK = 0.7;

const canvas = document.createElement("canvas");

const ctx = canvas.getContext("2d", {
    willReadFrequently: true
});

const exportCanvas = document.createElement("canvas");

const exportCtx = exportCanvas.getContext("2d");

let media = null;
let mediaType = "";

let animationId = null;
let lastFrame = 0;

let currentObjectURL = null;

let mediaDuration = 0;

let ffmpegInstance = null;

let isDownloading = false;

let sourceFile = null;

// GIF playback (a hidden <img> only gives the canvas its first frame).
const gifCanvas = document.createElement("canvas");
const gifCtx = gifCanvas.getContext("2d");
const patchCanvas = document.createElement("canvas");
const patchCtx = patchCanvas.getContext("2d");
let gifFrames = [];
let gifIndex = -1;
let gifStart = 0;
let gifRestore = null;

// True while the GIF export draws frames itself.
let manualRender = false;


// =====================================================
// 3. STATUS MESSAGE
// =====================================================

const status = document.getElementById("status");


// =====================================================
// 4. HELPER: WAIT
// =====================================================

function wait(milliseconds) {

    return new Promise(resolve => {
        setTimeout(resolve, milliseconds);
    });

}


// =====================================================
// 5. UPLOAD VIDEO OR GIF
// =====================================================

upload.addEventListener("change", function(event) {

    loadFile(event.target.files[0]);

    // Allows choosing the same file again.
    upload.value = "";

});


// Drag and drop
["dragenter", "dragover"].forEach(name => {
    uploadZone.addEventListener(name, event => {
        event.preventDefault();
        uploadZone.classList.add("dragover");
    });
});

["dragleave", "drop"].forEach(name => {
    uploadZone.addEventListener(name, event => {
        event.preventDefault();
        uploadZone.classList.remove("dragover");
    });
});

uploadZone.addEventListener("drop", event => {
    loadFile(event.dataTransfer.files[0]);
});


async function loadFile(file) {

    if (!file || isDownloading) return;

    try {

        // Stop the previous animation.
        cancelAnimationFrame(animationId);

        // Remove previous object URL.
        if (currentObjectURL) {
            URL.revokeObjectURL(currentObjectURL);
        }

        currentObjectURL = URL.createObjectURL(file);
        sourceFile = file;

        media = null;
        mediaDuration = 0;

        video.pause();
        video.muted = true;
        setAudioButton(false);
        ascii.innerHTML = "";
        placeholder.hidden = false;
        fileMeta.textContent = "No file selected";

        status.textContent = "Loading media...";


        // ---------------------------------------------
        // VIDEO UPLOAD
        // ---------------------------------------------

        if (file.type.startsWith("video/")) {

            media = video;
            mediaType = "video";

            video.src = currentObjectURL;

            await new Promise((resolve, reject) => {

                video.onloadedmetadata = resolve;

                video.onerror = () => {
                    reject(new Error("Unable to load video."));
                };

            });

            if (!Number.isFinite(video.duration)) {
                throw new Error("Invalid video duration.");
            }

            mediaDuration = video.duration;

            video.currentTime = 0;

            await video.play();

            startAnimation();

        }


        // ---------------------------------------------
        // GIF UPLOAD
        // ---------------------------------------------

        else if (
            file.type === "image/gif" ||
            file.name.toLowerCase().endsWith(".gif")
        ) {

            mediaType = "gif";

            // Read every frame and the real duration.
            mediaDuration = await loadGIF(file);

            media = gifCanvas;

            startAnimation();

        }


        // ---------------------------------------------
        // INVALID FILE
        // ---------------------------------------------

        else {

            throw new Error(
                "Please upload a video or GIF file."
            );

        }


        placeholder.hidden = true;

        fileMeta.textContent =
            `${file.name} · ${(file.size / 1048576).toFixed(1)} MB`;

        const isVideo = mediaType === "video";
        audioToggle.disabled = !isVideo;
        audioHint.textContent = isVideo
            ? "Click to hear it and include it in exports"
            : "Available for video sources";

        status.textContent = "Media loaded successfully!";

        // Update available formats.
        updateFormatOptions();

    }

    catch (error) {

        console.error(error);

        status.textContent = error.message;

        alert(error.message);

    }

}


// =====================================================
// 6. GIF FRAMES
// =====================================================

async function loadGIF(file) {

    // Import GIF parser.
    const {
        parseGIF,
        decompressFrames
    } = await import(
        "https://cdn.jsdelivr.net/npm/gifuct-js@2.1.2/+esm"
    );

    const parsedGIF = parseGIF(await file.arrayBuffer());

    gifFrames = decompressFrames(parsedGIF, true);

    if (!gifFrames.length) {
        throw new Error("Unable to load GIF.");
    }

    gifCanvas.width = parsedGIF.lsd.width;
    gifCanvas.height = parsedGIF.lsd.height;

    gifIndex = -1;
    gifStart = performance.now();
    showGIFFrame(0);

    const totalDuration = gifFrames.reduce(
        (total, frame) => total + (frame.delay || 100),
        0
    );

    return totalDuration / 1000;

}


// Draw the GIF as it looks at the given time.
function showGIFFrame(seconds) {

    let remaining = (seconds % (mediaDuration || Infinity)) * 1000;
    let target = 0;

    while (
        target < gifFrames.length - 1 &&
        remaining >= (gifFrames[target].delay || 100)
    ) {
        remaining -= gifFrames[target].delay || 100;
        target++;
    }

    // Looped back to the start.
    if (target < gifIndex) {
        gifIndex = -1;
    }

    if (gifIndex === -1) {
        gifCtx.clearRect(0, 0, gifCanvas.width, gifCanvas.height);
    }

    while (gifIndex < target) {

        const previous = gifFrames[gifIndex];

        // Apply the previous frame's disposal rule.
        if (previous && previous.disposalType === 2) {
            const d = previous.dims;
            gifCtx.clearRect(d.left, d.top, d.width, d.height);
        }
        else if (previous && previous.disposalType === 3) {
            gifCtx.putImageData(gifRestore, 0, 0);
        }

        const frame = gifFrames[++gifIndex];
        const { left, top, width, height } = frame.dims;

        if (frame.disposalType === 3) {
            gifRestore = gifCtx.getImageData(
                0, 0, gifCanvas.width, gifCanvas.height
            );
        }

        patchCanvas.width = width;
        patchCanvas.height = height;
        patchCtx.putImageData(
            new ImageData(frame.patch, width, height), 0, 0
        );

        gifCtx.drawImage(patchCanvas, left, top);

    }

}


// =====================================================
// 7. UPDATE DOWNLOAD FORMATS
// =====================================================

function updateFormatOptions() {

    const gifOption = [...format.options].find(
        option => option.value === "gif"
    );

    if (!gifOption) return;


    // GIF unavailable above 60 seconds.
    if (mediaDuration > 60) {

        gifOption.disabled = true;

        gifOption.textContent =
            "GIF (Unavailable: over 1 minute)";

        if (format.value === "gif") {
            format.value = "webm";
        }

        status.textContent =
            "GIF download is unavailable for files longer than 1 minute.";

    }

    else {

        gifOption.disabled = false;

        gifOption.textContent = "GIF";

        status.textContent =
            "All download formats are available.";

    }

}


// =====================================================
// 8. START ASCII ANIMATION
// =====================================================

function startAnimation() {

    lastFrame = 0;

    cancelAnimationFrame(animationId);

    animate();

}


// =====================================================
// 9. ASCII ANIMATION ENGINE
// =====================================================

function animate(timestamp = 0) {

    animationId = requestAnimationFrame(animate);

    const interval = 1000 / Number(fps.value);

    // The 2 ms margin stops frames being skipped by tiny timing jitter.
    if (timestamp - lastFrame < interval - 2) {
        return;
    }

    lastFrame = timestamp;

    if (!media || manualRender) return;

    if (mediaType === "gif") {
        showGIFFrame((performance.now() - gifStart) / 1000);
    }

    renderASCII();

}


// Convert the current picture into ASCII.
function renderASCII() {


    // Get source dimensions.
    const sourceWidth = mediaType === "gif"
        ? media.width
        : media.videoWidth;

    const sourceHeight = mediaType === "gif"
        ? media.height
        : media.videoHeight;

    if (!sourceWidth || !sourceHeight) return;


    // Calculate ASCII dimensions.
    const width = Number(resolution.value);

    const aspectRatio = sourceWidth / sourceHeight;

    const height = Math.max(
        1,
        Math.floor(width / aspectRatio * 0.55)
    );


    canvas.width = width;
    canvas.height = height;


    // Draw source media.
    ctx.drawImage(
        media,
        0,
        0,
        width,
        height
    );


    const imageData = ctx.getImageData(
        0,
        0,
        width,
        height
    );

    const pixels = imageData.data;


    // Picture size, with the same shape as the source.
    // H.264 (MP4) needs even numbers.
    const cellWidth = 8;

    const outputWidth = width * cellWidth + (width * cellWidth) % 2;
    const outputHeight =
        Math.max(2, Math.round(outputWidth / aspectRatio / 2) * 2);

    // Resize only when needed (resizing is slow).
    if (
        exportCanvas.width !== outputWidth ||
        exportCanvas.height !== outputHeight
    ) {
        exportCanvas.width = outputWidth;
        exportCanvas.height = outputHeight;
    }

    if (exportCanvas.parentNode !== ascii) {
        ascii.appendChild(exportCanvas);
    }

    const cellW = outputWidth / width;
    const cellH = outputHeight / height;


    // 1. All the cell colours in one step.
    exportCtx.imageSmoothingEnabled = false;
    exportCtx.globalAlpha = 1;
    exportCtx.drawImage(canvas, 0, 0, outputWidth, outputHeight);


    // 2. Characters on top. Semi-transparent black gives
    //    a deeper shade of whatever colour is underneath.
    const glyphs = getGlyphs(cellW, cellH);

    exportCtx.globalAlpha = 1 - INK;

    for (let y = 0; y < height; y++) {

        for (let x = 0; x < width; x++) {

            const index = (y * width + x) * 4;

            // Calculate brightness.
            const brightness = (
                pixels[index] * 0.299 +
                pixels[index + 1] * 0.587 +
                pixels[index + 2] * 0.114
            ) / 255;

            const charIndex = Math.floor(
                brightness * (characters.length - 1)
            );

            if (characters[charIndex] !== " ") {
                exportCtx.drawImage(
                    glyphs[charIndex], x * cellW, y * cellH
                );
            }

        }

    }

    exportCtx.globalAlpha = 1;

}


// Draw each character once and reuse it.
let glyphCache = [];
let glyphSize = "";

function getGlyphs(cellW, cellH) {

    const size = `${cellW}x${cellH}`;

    if (size !== glyphSize) {

        glyphSize = size;

        glyphCache = [...characters].map(character => {

            const glyph = document.createElement("canvas");
            glyph.width = Math.ceil(cellW);
            glyph.height = Math.ceil(cellH);

            const g = glyph.getContext("2d");
            g.font = "bold 12px monospace";
            g.textBaseline = "middle";
            g.textAlign = "center";
            g.fillText(character, cellW / 2, cellH / 2);

            return glyph;

        });

    }

    return glyphCache;

}


// =====================================================
// 10. JUMP TO A MOMENT IN THE VIDEO
// =====================================================

function seekVideo(time) {

    return new Promise((resolve, reject) => {

        const timeout = setTimeout(
            () => reject(new Error("Video seeking timed out.")),
            10000
        );

        video.addEventListener("seeked", () => {
            clearTimeout(timeout);
            resolve();
        }, { once: true });

        video.currentTime = time;

    });

}


// =====================================================
// 12. LOAD FFMPEG
// =====================================================

async function loadFFmpeg() {

    if (ffmpegInstance) {
        return ffmpegInstance;
    }


    status.textContent = "Loading FFmpeg...";


    // Load FFmpeg library.
    if (!window.FFmpeg) {

        const script = document.createElement("script");

        script.src =
            "https://unpkg.com/@ffmpeg/ffmpeg@0.11.6/dist/ffmpeg.min.js";

        document.head.appendChild(script);


        await new Promise((resolve, reject) => {

            script.onload = resolve;

            script.onerror = () => {

                reject(
                    new Error("Unable to load FFmpeg.")
                );

            };

        });

    }


    // Create FFmpeg instance.
    const ffmpeg = FFmpeg.createFFmpeg({

        log: false,

        // Load the single-threaded FFmpeg core.
        corePath:
            "https://unpkg.com/@ffmpeg/core-st@0.11.1/dist/ffmpeg-core.js",

        // IMPORTANT:
        // core-st uses "main" instead of "proxy_main".
        mainName: "main"

    });


    // Track conversion progress.
    ffmpeg.setProgress(({ ratio }) => {

        if (Number.isFinite(ratio)) {

            status.textContent =
                `Building the video: ${Math.min(100, Math.floor(ratio * 100))}%`;

        }

    });


    // Initialize FFmpeg.
    await ffmpeg.load();


    ffmpegInstance = ffmpeg;

    return ffmpeg;

}


// =====================================================
// 13. WEBM AND MP4 EXPORT (frame by frame)
// =====================================================

// Frames are made one at a time, so a slow computer only
// takes longer. The finished video stays smooth.
async function exportVideo(type) {

    const ffmpeg = await loadFFmpeg();

    const frameRate = Number(fps.value);

    const totalFrames = Math.max(
        1, Math.round(mediaDuration * frameRate)
    );

    const withAudio = mediaType === "video" && !video.muted;

    const files = [];

    const writeFile = (name, bytes) => {
        ffmpeg.FS("writeFile", name, bytes);
        files.push(name);
    };

    manualRender = true;

    try {

        if (mediaType === "video") {
            video.pause();
        }

        for (let frame = 0; frame < totalFrames; frame++) {

            const time = frame / frameRate;

            if (mediaType === "video") {
                await seekVideo(
                    Math.min(time, Math.max(0, mediaDuration - 0.001))
                );
            }
            else {
                showGIFFrame(time);
            }

            renderASCII();

            const picture = await new Promise(resolve => {
                exportCanvas.toBlob(resolve, "image/jpeg", 0.92);
            });

            writeFile(
                `f${String(frame).padStart(5, "0")}.jpg`,
                new Uint8Array(await picture.arrayBuffer())
            );

            status.textContent =
                `Drawing frame ${frame + 1}/${totalFrames}`;

        }

        const args = ["-framerate", String(frameRate), "-i", "f%05d.jpg"];

        if (withAudio) {
            writeFile(
                "source",
                new Uint8Array(await sourceFile.arrayBuffer())
            );
            args.push("-i", "source", "-map", "0:v:0", "-map", "1:a:0?");
        }

        if (type === "mp4") {
            args.push(
                "-c:v", "libx264", "-preset", "ultrafast", "-crf", "18",
                "-c:a", "aac", "-movflags", "+faststart"
            );
        }
        else {
            args.push(
                "-c:v", "libvpx", "-b:v", "8M",
                "-deadline", "realtime", "-cpu-used", "5",
                "-c:a", "libvorbis"
            );
        }

        const output = `output.${type}`;

        args.push(
            "-pix_fmt", "yuv420p",
            "-t", String(totalFrames / frameRate),
            output
        );

        status.textContent = "Building the video...";

        await ffmpeg.run(...args);

        files.push(output);

        return new Blob(
            [ffmpeg.FS("readFile", output)],
            { type: `video/${type}` }
        );

    }

    finally {

        files.forEach(name => {
            try {
                ffmpeg.FS("unlink", name);
            }
            catch (error) {
                console.warn("Temporary file cleanup:", error);
            }
        });

        // This converter can only run once, so close it.
        // The next download loads a fresh one.
        try {
            ffmpeg.exit();
        }
        catch (error) {
            console.warn("Converter cleanup:", error);
        }

        ffmpegInstance = null;

        manualRender = false;

        if (mediaType === "video") {
            video.currentTime = 0;
            video.play().catch(console.error);
        }

    }

}


// =====================================================
// 14. GIF EXPORT
// =====================================================

async function exportGIF() {

    // Restrict GIF downloads above 60 seconds.
    if (mediaDuration > 60) {

        throw new Error(
            "GIF download is unavailable for files longer than 1 minute."
        );

    }


    status.textContent =
        "Loading GIF encoder...";


    // Import GIF encoder.
    const {
        GIFEncoder,
        quantize,
        applyPalette
    } = await import(
        "https://cdn.jsdelivr.net/npm/gifenc@1.0.3/+esm"
    );


    const encoder = GIFEncoder();

    // GIF players slow down anything faster than 50 FPS.
    const frameRate = Math.min(Number(fps.value), 50);

    const delay = Math.round(1000 / frameRate);


    const totalFrames = Math.ceil(
        mediaDuration * frameRate
    );


    manualRender = true;

    try {

        if (mediaType === "video") {
            video.pause();
        }


        // Capture individual ASCII frames.
        for (let frame = 0; frame < totalFrames; frame++) {

            const time = frame / frameRate;


            // Jump to the exact moment of this frame.
            if (mediaType === "video") {
                await seekVideo(time);
            }
            else {
                showGIFFrame(time);
            }

            renderASCII();


            const imageData = exportCtx.getImageData(
                0,
                0,
                exportCanvas.width,
                exportCanvas.height
            );


            // Generate color palette.
            const palette = quantize(
                imageData.data,
                256
            );


            // Convert pixels to indexed colors.
            const indexed = applyPalette(
                imageData.data,
                palette
            );


            // Write GIF frame.
            encoder.writeFrame(
                indexed,
                imageData.width,
                imageData.height,
                { palette, delay, repeat: 0 }
            );


            // Update progress.
            status.textContent =
                `Creating GIF: ${frame + 1}/${totalFrames}`;


            // Let the page update.
            await wait(0);

        }

    }

    finally {

        manualRender = false;

        // Restore video preview.
        if (mediaType === "video") {
            video.currentTime = 0;
            video.play().catch(console.error);
        }

    }


    // Finish GIF.
    encoder.finish();


    return new Blob(

        [encoder.bytes()],

        { type: "image/gif" }

    );

}


// =====================================================
// 15. DOWNLOAD HELPER
// =====================================================

function downloadFile(blob, filename) {

    if (!blob || !blob.size) {

        throw new Error(
            "The generated file is empty."
        );

    }


    // Create temporary download URL.
    const url = URL.createObjectURL(blob);


    // Create download link.
    const link = document.createElement("a");

    link.href = url;

    link.download = filename;


    document.body.appendChild(link);


    // Trigger download.
    link.click();


    link.remove();


    // Release memory later.
    setTimeout(() => {

        URL.revokeObjectURL(url);

    }, 60000);

}


// Settings must not change while frames are being made.
function setControlsLocked(locked) {

    resolution.disabled = locked;
    fps.disabled = locked;
    format.disabled = locked;
    upload.disabled = locked;

}


// =====================================================
// 16. DOWNLOAD BUTTON
// =====================================================

download.addEventListener("click", async function() {

    // Prevent multiple simultaneous downloads.
    if (isDownloading) return;


    // Check uploaded media.
    if (!media) {

        alert(
            "Please upload a video or GIF first."
        );

        return;

    }


    const selectedFormat = format.value;


    // Check GIF duration.
    if (
        selectedFormat === "gif" &&
        mediaDuration > 60
    ) {

        alert(
            "GIF download is unavailable for files longer than 1 minute."
        );

        return;

    }


    isDownloading = true;

    download.disabled = true;
    setControlsLocked(true);

    download.textContent = "Preparing Download...";


    try {

        let blob;

        let filename;


        // ---------------------------------------------
        // WEBM DOWNLOAD
        // ---------------------------------------------

        if (selectedFormat === "webm") {

            status.textContent =
                "Creating WebM video...";

            blob = await exportVideo("webm");

            filename = "ASCII-Studio.webm";

        }


        // ---------------------------------------------
        // MP4 DOWNLOAD
        // ---------------------------------------------

        else if (selectedFormat === "mp4") {

            blob = await exportVideo("mp4");

            filename = "ASCII-Studio.mp4";

        }


        // ---------------------------------------------
        // GIF DOWNLOAD
        // ---------------------------------------------

        else if (selectedFormat === "gif") {

            blob = await exportGIF();

            filename = "ASCII-Studio.gif";

        }


        else {

            throw new Error(
                "Unsupported download format."
            );

        }


        // Trigger browser download.
        status.textContent =
            "Starting download...";


        downloadFile(blob, filename);


        status.textContent =
            "Download completed successfully!";

    }


    catch (error) {

        console.error(
            "Download error:",
            error
        );


        status.textContent =
            "Download failed: " + error.message;


        alert(
            "Download failed: " + error.message
        );

    }


    finally {

        // Restore download button.
        isDownloading = false;

        download.disabled = false;
        setControlsLocked(false);

        download.textContent =
            "Download ASCII Video";

    }

});


// =====================================================
// 17. SLIDERS AND AUDIO BUTTON
// =====================================================

function updateLabels() {

    resolutionValue.textContent = resolution.value;

    fpsValue.textContent = `${fps.value} FPS`;

}

resolution.addEventListener("input", updateLabels);
fps.addEventListener("input", updateLabels);


function setAudioButton(isOn) {

    audioToggle.classList.toggle("is-on", isOn);
    audioToggle.setAttribute("aria-pressed", String(isOn));
    audioToggleText.textContent = isOn ? "SOUND ON" : "MUTED";

}

audioToggle.addEventListener("click", () => {

    if (isDownloading) return;

    video.muted = !video.muted;

    setAudioButton(!video.muted);

});


// =====================================================
// 18. INITIALIZATION
// =====================================================

updateLabels();

updateFormatOptions();

status.textContent =
    "Upload a video or GIF to get started.";

// =====================================================
// 19. ANIMATED LOGO HEADING
// =====================================================

function animateLogo() {

    const logo = document.querySelector(".logo");
    const name = logo.querySelector(".logo-icon + span");

    // Wrap each letter. The real letter keeps its width,
    // so nothing shifts while symbols flicker over it.
    const letters = [];

    [name, name.querySelector(".logo-light")].forEach(element => {

        [...element.childNodes]
            .filter(node => node.nodeType === Node.TEXT_NODE)
            .forEach(node => {

                const spans = [...node.textContent.trim()].map(letter => {

                    const span = document.createElement("span");
                    span.className = "logo-letter";
                    span.textContent = letter;
                    letters.push(span);
                    return span;

                });

                node.replaceWith(...spans);

            });

    });


    // Narrow symbols, so they do not overlap.
    const symbols = "*+=-:;!|/";

    let timer = null;

    function scramble() {

        clearInterval(timer);

        let step = 0;

        timer = setInterval(() => {

            letters.forEach((span, i) => {

                // Letters settle one by one, left to right.
                if (step > i * 2 + 4) {
                    delete span.dataset.symbol;
                }
                else {
                    span.dataset.symbol = symbols[
                        Math.floor(Math.random() * symbols.length)
                    ];
                }

            });

            if (++step > letters.length * 2 + 4) {
                clearInterval(timer);
            }

        }, 60);

    }


    // Skip for people who turn motion off on their device.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    scramble();
    setInterval(scramble, 4000);
    logo.addEventListener("mouseenter", scramble);

}

animateLogo();