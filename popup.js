// popup.js
const statusDiv = document.getElementById('result');
let activeTabId = null; // Store tab ID so the retry button knows where to send the command

document.addEventListener('DOMContentLoaded', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) return;
    activeTabId = tab.id;

    chrome.tabs.sendMessage(tab.id, { action: "getProgress" }, (state) => {
        if (chrome.runtime.lastError) {
            scanForVideos(tab);
        } else if (state && (state.isDownloading || state.status === "error" || state.status === "done")) {
            renderProgressBar(state);
        } else {
            scanForVideos(tab);
        }
    });
});

chrome.runtime.onMessage.addListener((msg) => {
    if (msg.action === "downloadProgress") {
        renderProgressBar(msg);
    }
});

function renderProgressBar(state) {
    let barColor = "#4CAF50"; // Green by default
    if (state.status === "error") barColor = "#f44336"; // Red on error

    let html = `
        <h4 style="margin:0 0 10px 0; color:${barColor};">📥 PC Downloader</h4>
        <div style="background: #2d2d2d; padding: 15px; border-radius: 8px; border: 1px solid #444; color: white;">
            <div style="display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 5px;">
                <span>${state.text}</span>
                <span style="font-weight: bold; color: ${barColor};">${state.percent}%</span>
            </div>
            <div style="width: 100%; background: #111; border-radius: 4px; height: 12px; overflow: hidden; margin-bottom: 8px;">
                <div style="width: ${state.percent}%; height: 100%; background: ${barColor}; transition: width 0.3s ease;"></div>
            </div>
            <div style="font-size: 11px; color: #aaa; text-align: right;">
                ${state.stats || (state.status === "error" ? "Stopped" : "Calculating...")}
            </div>
        </div>
    `;

    // Add Retry Button if Error
    if (state.status === "error") {
        html += `
            <button id="retry-btn" style="width: 100%; margin-top: 10px; background-color: #f44336; color: white; border: none; padding: 8px; border-radius: 4px; cursor: pointer; font-weight: bold;">
                🔄 Retry Download
            </button>
        `;
    } 
    // Add Success Text if Done
    else if (state.status === "done") {
        html += `<div style="margin-top:10px; color:#4CAF50; font-weight:bold; text-align:center;">✅ Download Complete!</div>`;
    }

    statusDiv.innerHTML = html;

    // Attach listener to Retry Button
    if (state.status === "error") {
        document.getElementById('retry-btn').addEventListener('click', () => {
            renderProgressBar({ text: "Reconnecting...", percent: 0, status: "running", stats: "" });
            chrome.tabs.sendMessage(activeTabId, { 
                action: "startNativeDownload", 
                url: state.lastUrl, 
                title: state.lastTitle 
            });
        });
    }
}

async function scanForVideos(tab) {
    statusDiv.innerHTML = "Filtering streams...";
    const sanitizedTitle = (tab.title || "Video").replace(/[\/\?<>\\:\*\|":]/g, "").trim();

    chrome.runtime.sendMessage({ action: "getDetectedVideos" }, (response) => {
        if (response && response.videos && response.videos.length > 0) {
            statusDiv.innerHTML = `<h4 style="margin-bottom: 10px;">Target: ${sanitizedTitle}</h4>`;
            
            response.videos.forEach((video) => {
                const streamDiv = document.createElement('div');
                streamDiv.style.marginBottom = "12px";
                streamDiv.style.padding = "10px";
                streamDiv.style.border = "1px solid #ccc";
                streamDiv.style.borderRadius = "5px";
                const shortUrl = video.url.length > 50 ? video.url.substring(0, 50) + '...' : video.url;

                if (video.type === 'mp4') {
                    streamDiv.innerHTML = `<strong>🎥 Main Video File (${video.size})</strong><br><span style="font-size: 10px; color: gray;">${shortUrl}</span><br>`;
                    const dlBtn = document.createElement('button');
                    dlBtn.innerText = "⬇️ Download MP4 File";
                    dlBtn.style.marginTop = "5px";
                    dlBtn.style.cursor = "pointer";
                    dlBtn.addEventListener('click', () => {
                        chrome.downloads.download({ url: video.url, filename: sanitizedTitle + ".mp4" });
                    });
                    streamDiv.appendChild(dlBtn);
                } else if (video.type === 'm3u8') {
                    streamDiv.innerHTML = `<strong>📁 HLS Video Playlist</strong><br><span style="font-size: 10px; color: gray;">${shortUrl}</span><br>`;
                    const sendBtn = document.createElement('button');
                    sendBtn.innerText = "🚀 Extract Native Stream";
                    sendBtn.style.marginTop = "5px";
                    sendBtn.style.cursor = "pointer";
                    sendBtn.style.backgroundColor = "#4CAF50"; 
                    sendBtn.style.color = "white";
                    sendBtn.style.border = "none";
                    sendBtn.style.padding = "5px 10px";
                    
                    sendBtn.addEventListener('click', () => {
                        renderProgressBar({ text: "Connecting...", percent: 0, status: "running", stats: "" });
                        chrome.tabs.sendMessage(tab.id, { 
                            action: "startNativeDownload", 
                            url: video.url, 
                            title: sanitizedTitle 
                        });
                    });
                    streamDiv.appendChild(sendBtn);
                }
                statusDiv.appendChild(streamDiv);
            });
        } else {
            statusDiv.innerHTML = "<em>No large media files detected yet. Let the video play for a moment and retry.</em>";
        }
    });
}