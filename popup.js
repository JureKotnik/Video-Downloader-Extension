// popup.js
const statusDiv = document.getElementById('result');

document.getElementById('downloadBtn').addEventListener('click', async () => {
  statusDiv.innerHTML = "Filtering streams...";
  
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const rawTitle = tab ? tab.title : "Video_Download";
  const sanitizedTitle = rawTitle.replace(/[\/\?<>\\:\*\|":]/g, "").trim();

  chrome.runtime.sendMessage({ action: "getDetectedVideos" }, (response) => {
    if (response && response.videos.length > 0) {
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
          sendBtn.innerText = "🚀 Native Extract to PC";
          sendBtn.style.marginTop = "5px";
          sendBtn.style.cursor = "pointer";
          sendBtn.style.backgroundColor = "#4CAF50"; 
          sendBtn.style.color = "white";
          sendBtn.style.border = "none";
          sendBtn.style.padding = "5px 10px";
          
          sendBtn.addEventListener('click', () => {
            sendBtn.disabled = true;
            sendBtn.innerText = "Connecting to page...";
            
            // 1. Send the command to content.js on the active tab
            chrome.tabs.sendMessage(tab.id, {
                action: "startNativeDownload",
                url: video.url
            }, (response) => {
                if (chrome.runtime.lastError) {
                    sendBtn.innerText = "❌ Reload Page & Try Again";
                    sendBtn.style.backgroundColor = "red";
                }
            });

            // 2. Listen for the live progress updates coming back from content.js
            const progressListener = (msg) => {
                if (msg.action === "downloadProgress") {
                    sendBtn.innerText = msg.text;
                    if (msg.status === "done") {
                        sendBtn.style.backgroundColor = "green";
                        chrome.runtime.onMessage.removeListener(progressListener);
                    } else if (msg.status === "error") {
                        sendBtn.style.backgroundColor = "red";
                        chrome.runtime.onMessage.removeListener(progressListener);
                    }
                }
            };
            chrome.runtime.onMessage.addListener(progressListener);
          });
          
          streamDiv.appendChild(sendBtn);
        }
                    
        statusDiv.appendChild(streamDiv);
      });
    } else {
      statusDiv.innerText = "No large media files detected yet. Let the video play for a moment and retry.";
    }
  });
});