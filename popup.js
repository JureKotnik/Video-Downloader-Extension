// popup.js
const statusDiv = document.getElementById('result');

// 1. GLOBAL LISTENER: Catch live updates if a download is already running
chrome.runtime.onMessage.addListener((msg) => {
    if (msg.action === "downloadProgress") {
        const activeBtn = document.getElementById('hls-download-btn');
        if (activeBtn) {
            activeBtn.innerText = msg.text;
            if (msg.status === "done") {
                activeBtn.style.backgroundColor = "green";
                activeBtn.disabled = false;
            } else if (msg.status === "error") {
                activeBtn.style.backgroundColor = "red";
                activeBtn.disabled = false;
            } else {
                activeBtn.disabled = true;
            }
        }
    }
});

// 2. The main logic
async function scanForVideos() {
  statusDiv.innerHTML = "Filtering streams...";
  
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  
  const rawTitle = tab.title || "Video_Download";
  const sanitizedTitle = rawTitle.replace(/[\/\?<>\\:\*\|":]/g, "").trim();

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
        } 
        else if (video.type === 'm3u8') {
          streamDiv.innerHTML = `<strong>📁 HLS Video Playlist</strong><br><span style="font-size: 10px; color: gray;">${shortUrl}</span><br>`;
          const sendBtn = document.createElement('button');
          sendBtn.id = 'hls-download-btn'; // Target ID for the global listener
          sendBtn.style.marginTop = "5px";
          sendBtn.style.cursor = "pointer";
          sendBtn.style.backgroundColor = "#4CAF50"; 
          sendBtn.style.color = "white";
          sendBtn.style.border = "none";
          sendBtn.style.padding = "5px 10px";
          
          // 3. SYNCHRONIZATION: Ask content.js for its exact current state
          chrome.tabs.sendMessage(tab.id, { action: "getDownloadState" }, (state) => {
              if (!chrome.runtime.lastError && state) {
                  sendBtn.innerText = state.text;
                  if (state.isDownloading) {
                      sendBtn.disabled = true;
                  } else if (state.status === "done") {
                      sendBtn.style.backgroundColor = "green";
                  } else if (state.status === "error") {
                      sendBtn.style.backgroundColor = "red";
                  }
              }
          });

            // Only trigger a new download if clicked
          sendBtn.addEventListener('click', () => {
            sendBtn.disabled = true;
            sendBtn.innerText = "Connecting to page...";
            // NEW: Pass the sanitizedTitle down to the content script
            chrome.tabs.sendMessage(tab.id, { action: "startNativeDownload", url: video.url, title: sanitizedTitle });
          });
          
          streamDiv.appendChild(sendBtn);
        }
                    
        statusDiv.appendChild(streamDiv);
      });
    } else {
      statusDiv.innerText = "No large media files detected yet. Let the video play for a moment and retry.";
    }
  });
}

// 4. AUTO-LOAD: Scan immediately when the extension icon is clicked
document.addEventListener('DOMContentLoaded', scanForVideos);

// Keep the button wired just in case you want to manually refresh the list
document.getElementById('downloadBtn').addEventListener('click', scanForVideos);