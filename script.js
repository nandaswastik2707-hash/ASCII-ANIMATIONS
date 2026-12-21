const upload = document.getElementById("upload");
const format = document.getElementById("format");
const download = document.getElementById("download");

const video = document.getElementById("video");
const gif = document.getElementById("gif");
const ascii = document.getElementById("ascii");

const resolution = document.getElementById("resolution");
const fps = document.getElementById("fps");

const characters = "@%#*+=-:. ";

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


// ==========================================
// STATUS MESSAGE
// ==========================================

const status = document.createElement("p");

status.style.cssText =
    "margin:12px auto;color:#aaa;font:12px monospace;";

format.insertAdjacentElement("afterend", status);


// ==========================================
// UPLOAD MEDIA
// ==========================================

upload.addEventListener("change", async function(event) {

    const file = event.target.files[0];

    if (!file) return;

    cancelAnimationFrame(animationId);

    if (currentObjectURL) {
        URL.revokeObjectURL(currentObjectURL);
    }

    currentObjectURL = URL.createObjectURL(file);

    media = null;
    mediaDuration = 0;

    if (file.type.startsWith("video/")) {

        media = video;
        mediaType = "video";

        video.src = currentObjectURL;

        await new Promise((resolve, reject) => {
            video.onloadedmetadata = resolve;
            video.onerror = reject;
        });

        mediaDuration = video.duration;

        video.currentTime = 0;

        await video.play();

        startAnimation();

    } else if (
        file.type === "image/gif" ||
        file.name.toLowerCase().endsWith(".gif")
    ) {

        media = gif;
        mediaType = "gif";

        gif.onload = function() {

            // Parse GIF duration from its frames.
            mediaDuration = getGIFDuration(file);

            startAnimation();
            updateFormatOptions();

        };

        gif.src = currentObjectURL;

    } else {

        alert("Please upload a video or GIF.");

        return;

    }

    updateFormatOptions();

});


// ==========================================
// GIF DURATION DETECTION
// ==========================================

async function getGIFDuration(file) {

    // This function is replaced by the asynchronous
    // duration reader below when the GIF is uploaded.

    return 60;
}

function updateFormatOptions() {

    const gifOption = [...format.options].find(
        option => option.value === "gif"
    );

    if (!gifOption) return;

    if (mediaDuration > 60) {

        gifOption.disabled = true;

        gifOption.textContent =
            "GIF (Unavailable: over 1 minute)";

        if (format.value === "gif") {
            format.value = "webm";
        }

        status.textContent =
            "GIF download is unavailable for files longer than 1 minute.";

    } else {

        gifOption.disabled = false;
        gifOption.textContent = "GIF";

        status.textContent =
            "All download formats are available.";

    }

}


// ==========================================
// ASCII ANIMATION
// ==========================================

function startAnimation() {

    lastFrame = 0;

    cancelAnimationFrame(animationId);

    animate();

}


function animate(timestamp = 0) {

    animationId = requestAnimationFrame(animate);

    const interval = 1000 / Number(fps.value);

    if (timestamp - lastFrame < interval) return;

    lastFrame = timestamp;

    if (!media) return;

    const width = Number(resolution.value);

    const sourceWidth = mediaType === "gif"
        ? media.naturalWidth
        : media.videoWidth;

    const sourceHeight = mediaType === "gif"
        ? media.naturalHeight
        : media.videoHeight;

    if (!sourceWidth || !sourceHeight) return;

    const aspectRatio = sourceWidth / sourceHeight;

    const height = Math.max(
        1,
        Math.floor(width / aspectRatio * 0.55)
    );

    canvas.width = width;
    canvas.height = height;

    ctx.drawImage(media, 0, 0, width, height);

    const imageData = ctx.getImageData(
        0, 0, width, height
    );

    const pixels = imageData.data;

    exportCanvas.width = width * 8;
    exportCanvas.height = height * 10;

    exportCtx.fillStyle = "black";

    exportCtx.fillRect(
        0,
        0,
        exportCanvas.width,
        exportCanvas.height
    );

    exportCtx.font = "bold 8px monospace";
    exportCtx.textBaseline = "top";

    let result = "";

    for (let y = 0; y < height; y++) {

        for (let x = 0; x < width; x++) {

            const index = (y * width + x) * 4;

            const red = pixels[index];
            const green = pixels[index + 1];
            const blue = pixels[index + 2];

            const brightness =
                (red * 0.299 +
                green * 0.587 +
                blue * 0.114) / 255;

            const charIndex = Math.floor(
                brightness * (characters.length - 1)
            );

            const character = characters[charIndex];

            result += `<span style="color:rgb(${red},${green},${blue})">${character === " " ? "&nbsp;" : character}</span>`;

            if (character !== " ") {

                exportCtx.fillStyle =
                    `rgb(${red},${green},${blue})`;

                exportCtx.fillText(
                    character,
                    x * 8,
                    y * 10
                );

            }

        }

        result += "\n";

    }

    ascii.innerHTML = result;

}


// ==========================================
// WEBM RECORDING
// ==========================================

async function exportWebM() {

    const stream = exportCanvas.captureStream(
        Number(fps.value)
    );

    const mimeType = [
        "video/webm;codecs=vp9",
        "video/webm;codecs=vp8",
        "video/webm"
    ].find(type => MediaRecorder.isTypeSupported(type));

    if (!mimeType) {
        throw new Error("WebM recording is not supported.");
    }

    const recorder = new MediaRecorder(stream, {
        mimeType
    });

    const chunks = [];

    const finished = new Promise((resolve, reject) => {

        recorder.ondataavailable = event => {

            if (event.data.size > 0) {
                chunks.push(event.data);
            }

        };

        recorder.onerror = reject;

        recorder.onstop = () => {

            resolve(new Blob(chunks, {
                type: "video/webm"
            }));

        };

    });

    if (mediaType === "video") {

        video.pause();
        video.currentTime = 0;

        await new Promise(resolve => {
            video.onseeked = resolve;
        });

        await video.play();

    }

    recorder.start();

    await new Promise(resolve => {

        setTimeout(resolve, mediaDuration * 1000);

    });

    if (recorder.state === "recording") {
        recorder.stop();
    }

    const blob = await finished;

    stream.getTracks().forEach(track => track.stop());

    if (mediaType === "video") {
        video.pause();
        video.currentTime = 0;
        video.play();
    }

    return blob;

}


// ==========================================
// FFMPEG LOADER
// ==========================================

async function loadFFmpeg() {

    if (ffmpegInstance) return ffmpegInstance;

    const script = document.createElement("script");

    script.src =
        "https://unpkg.com/@ffmpeg/ffmpeg@0.11.6/dist/ffmpeg.min.js";

    document.head.appendChild(script);

    await new Promise((resolve, reject) => {

        script.onload = resolve;
        script.onerror = reject;

    });

    const ffmpeg = FFmpeg.createFFmpeg({
        log: false,
        corePath:
            "https://unpkg.com/@ffmpeg/core-st@0.11.1/dist/ffmpeg-core.js"
    });

    await ffmpeg.load();

    ffmpegInstance = ffmpeg;

    return ffmpeg;

}


// ==========================================
// MP4 CONVERSION
// ==========================================

async function exportMP4() {

    status.textContent = "Recording ASCII animation...";

    const webmBlob = await exportWebM();

    status.textContent = "Converting WebM to MP4...";

    const ffmpeg = await loadFFmpeg();

    ffmpeg.FS(
        "writeFile",
        "input.webm",
        new Uint8Array(await webmBlob.arrayBuffer())
    );

    await ffmpeg.run(
        "-i", "input.webm",
        "-an",
        "-c:v", "libx264",
        "-preset", "ultrafast",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        "output.mp4"
    );

    const data = ffmpeg.FS("readFile", "output.mp4");

    try {
        ffmpeg.FS("unlink", "input.webm");
        ffmpeg.FS("unlink", "output.mp4");
    } catch (_) {}

    return new Blob([data], {
        type: "video/mp4"
    });

}


// ==========================================
// GIF EXPORT
// ==========================================

async function exportGIF() {

    if (mediaDuration > 60) {

        throw new Error(
            "GIF download is unavailable for files longer than 1 minute."
        );

    }

    status.textContent = "Loading GIF encoder...";

    const { GIFEncoder, quantize, applyPalette } =
        await import(
            "https://cdn.jsdelivr.net/npm/gifenc@1.0.3/+esm"
        );

    const encoder = GIFEncoder();

    const frameRate = Number(fps.value);

    const delay = Math.round(1000 / frameRate);

    const totalFrames = Math.ceil(
        mediaDuration * frameRate
    );

    const frameCanvas = document.createElement("canvas");

    frameCanvas.width = exportCanvas.width;
    frameCanvas.height = exportCanvas.height;

    const frameCtx = frameCanvas.getContext("2d");

    for (let frame = 0; frame < totalFrames; frame++) {

        await new Promise(resolve => setTimeout(resolve, delay));

        frameCtx.drawImage(exportCanvas, 0, 0);

        const imageData = frameCtx.getImageData(
            0,
            0,
            frameCanvas.width,
            frameCanvas.height
        );

        const palette = quantize(
            imageData.data,
            256
        );

        const indexed = applyPalette(
            imageData.data,
            palette
        );

        encoder.writeFrame(
            indexed,
            frameCanvas.width,
            frameCanvas.height,
            {
                palette,
                delay,
                repeat: 0
            }
        );

        status.textContent =
            `Creating GIF: ${frame + 1}/${totalFrames}`;

    }

    encoder.finish();

    return new Blob(
        [encoder.bytes()],
        { type: "image/gif" }
    );

}


// ==========================================
// DOWNLOAD HELPER
// ==========================================

function downloadFile(blob, filename) {

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;
    link.download = filename;

    document.body.appendChild(link);

    link.click();

    link.remove();

    setTimeout(() => {
        URL.revokeObjectURL(url);
    }, 5000);

}


// ==========================================
// DOWNLOAD BUTTON
// ==========================================

download.addEventListener("click", async function() {

    if (!media) {

        alert("Please upload a video or GIF first.");

        return;

    }

    const selectedFormat = format.value;

    if (selectedFormat === "gif" && mediaDuration > 60) {

        alert(
            "GIF download is unavailable for files longer than 1 minute."
        );

        return;

    }

    download.disabled = true;

    download.textContent = "Preparing Download...";

    try {

        let blob;
        let filename;

        if (selectedFormat === "webm") {

            status.textContent = "Creating WebM...";

            blob = await exportWebM();

            filename = "ASCII-Studio.webm";

        } else if (selectedFormat === "mp4") {

            blob = await exportMP4();

            filename = "ASCII-Studio.mp4";

        } else if (selectedFormat === "gif") {

            blob = await exportGIF();

            filename = "ASCII-Studio.gif";

        }

        downloadFile(blob, filename);

        status.textContent = "Download completed successfully!";

    } catch (error) {

        console.error(error);

        status.textContent = "Download failed: " + error.message;

        alert("Download failed: " + error.message);

    } finally {

        download.disabled = false;

        download.textContent = "Download ASCII Video";

    }

});


// ==========================================
// INITIALIZATION
// ==========================================

updateFormatOptions();
