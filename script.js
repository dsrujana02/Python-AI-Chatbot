const chatBox = document.getElementById("chat-box");
const userInput = document.getElementById("user-input");
const sendBtn = document.getElementById("send-btn");
const voiceBtn=document.getElementById("voice-btn");
const responseLanguage=document.getElementById("response-language");
const historyList = document.getElementById("history-list");
historyList.addEventListener("click", (event)=>{
    if(event.target.closest(".history-item"))
    {
        dashboard.classList.remove("sidebar-open");
    }
});
const searchChat= document.getElementById("search-chat");
const newChatBtn = document.getElementById("new-chat-btn");
const clearHistoryBtn = document.getElementById("clear-history-btn");

let currentConversationId = null;


// Display messages with timestamp and Markdown formatting
function addMessage(message, className, timestamp = null, historyId=null) {

    const messageDiv = document.createElement("div");
    messageDiv.className = className;

    const textDiv = document.createElement("div");

    // Format AI responses using Markdown
    if (
        className === "bot-message" &&
        window.marked &&
        window.DOMPurify
    ) {
        const formattedHTML = marked.parse(message);
        textDiv.innerHTML = DOMPurify.sanitize(formattedHTML);
        if (window.hljs){ textDiv.querySelectorAll("pre code").forEach((block)=>{window.hljs.highlightElement(block);
        });}
    } else {
        textDiv.textContent = message;
    }

    const timeDiv = document.createElement("small");
    timeDiv.className = "message-time";

    const messageTime = timestamp
        ? new Date(timestamp.replace(" ", "T"))
        : new Date();

    timeDiv.textContent = messageTime.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit"
    });

    messageDiv.appendChild(textDiv);
    messageDiv.appendChild(timeDiv);
    if (className==="user-message"&& historyId!==null ) {
        const editBtn = document.createElement("button");
        editBtn.textContent="Edit";
        editBtn.className="edit-btn";
        editBtn.addEventListener("click", ()=>{
            userInput.value=message;
            userInput.dataset.editingId=historyId;
            userInput.focus();
            sendBtn.textContent="Update";
        });
        messageDiv.appendChild(editBtn);
    }

    // Copy button for AI responses
    if (className === "bot-message") {

        const copyBtn = document.createElement("button");
        copyBtn.textContent = "Copy";
        copyBtn.className = "copy-btn";

        copyBtn.addEventListener("click", async () => {
            try {
                await navigator.clipboard.writeText(message);
                copyBtn.textContent = "Copied!";

                setTimeout(() => {
                    copyBtn.textContent = "Copy";
                }, 1500);

            } catch (error) {
                console.error("Copy failed:", error);
            }
        });

        messageDiv.appendChild(copyBtn);
        // Text to Speech button
        const speakBtn = document.createElement("button");
        speakBtn.textContent = "🔊";
        speakBtn.className = "speak-btn";
        speakBtn.title = "Listen to AI response";
        speakBtn.addEventListener("click", () => {
            if (window.speechSynthesis.speaking) {
                window.speechSynthesis.cancel();
                speakBtn.textContent = "🔊";
                return;
            }
            const speech = new SpeechSynthesisUtterance(message);
            speech.lang = "en-IN";
            speech.rate = 1;
            speech.pitch = 1;
            speech.onend = () => {
                speakBtn.textContent = "🔊";
            };
            speakBtn.textContent = "🔇";
            window.speechSynthesis.speak(speech);
        });
        messageDiv.appendChild(speakBtn);
        // Regenerate AI response button
        const regenerateBtn = document.createElement("button");
        regenerateBtn.textContent = "🔄 Regenerate";
        regenerateBtn.className = "regenerate-btn";
        regenerateBtn.title = "Generate a new AI response";
        regenerateBtn.addEventListener("click", async () => {
            regenerateBtn.textContent = "Generating...";
            regenerateBtn.disabled = true;
            try {
                const response = await fetch(`/regenerate/${historyId}`, {
                    method: "POST"
                });
                const data = await response.json();
                if (!response.ok) {
                    throw new Error(data.error || "Regeneration failed");
                }
                await openConversation(currentConversationId);
            } catch (error) {
                console.error("Regenerate Error:", error);
                alert("Unable to regenerate response. Please try again.");
            } finally {
                regenerateBtn.textContent = "🔄 Regenerate";
                regenerateBtn.disabled = false;
            }
        });
        messageDiv.appendChild(regenerateBtn);
    }

    chatBox.appendChild(messageDiv);
    chatBox.scrollTop = chatBox.scrollHeight;
}

function addDateSeparator(timestamp) {

    const date = new Date(timestamp.replace(" ", "T"));
    const today = new Date();
    const yesterday = new Date();

    yesterday.setDate(today.getDate() - 1);

    const dateKey = date.toDateString();

    let label;

    if (dateKey === today.toDateString()) {
        label = "Today";
    } else if (dateKey === yesterday.toDateString()) {
        label = "Yesterday";
    } else {
        label = date.toLocaleDateString([], {
            day: "numeric",
            month: "long",
            year: "numeric"
        });
    }

    const separator = document.createElement("div");
    separator.className = "date-separator";
    separator.textContent = label;

    chatBox.appendChild(separator);
}

// Load conversations
async function loadConversations() {

    try {

        const response = await fetch("/conversations");

        if (!response.ok) {
            throw new Error("Unable to load conversations");
        }

        const conversations = await response.json();

        historyList.innerHTML = "";

        if (conversations.length === 0) {
            historyList.textContent = "No chat history yet.";
            return;
        }

        conversations.forEach(conversation => {

            const item = document.createElement("div");
            item.className = "history-item";

            if (conversation.id === currentConversationId) {
                item.classList.add("active");
            }

            const title = document.createElement("span");
            title.textContent = conversation.title;
            // Rename button
            const renameBtn = document.createElement("button");
            renameBtn.textContent = "✏️";
            renameBtn.title = "Rename chat";
            renameBtn.addEventListener("click", async (event) => {
                event.stopPropagation();
                const newTitle = prompt("Enter new chat title:", conversation.title);
                if (!newTitle || !newTitle.trim()) return;
                try {
                    const response = await fetch(`/rename-chat/${conversation.id}`, {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify({
                            title: newTitle.trim()
                        })
                    });
                    const data = await response.json();
                    if (!response.ok) {
                        throw new Error(data.error || "Rename failed");
                    }
                    await loadConversations();
                } catch (error) {
                    alert("Unable to rename chat.");
                    console.error(error);
                }
            });
            const deleteBtn = document.createElement("button");
            deleteBtn.textContent = "🗑️";
            deleteBtn.title = "Delete chat";

            deleteBtn.addEventListener("click", async (event) => {

                event.stopPropagation();

                const confirmDelete = confirm(
                    "Are you sure you want to delete this chat?"
                );

                if (!confirmDelete) return;

                try {

                    const result = await fetch(
                        `/delete-chat/${conversation.id}`,
                        { method: "DELETE" }
                    );

                    if (!result.ok) {
                        throw new Error("Delete failed");
                    }

                    if (currentConversationId === conversation.id) {

                        currentConversationId = null;

                        sessionStorage.removeItem("currentConversationId");

                        chatBox.innerHTML = "";

                        addMessage(
                            "Hello! How can I help you today?",
                            "bot-message"
                        );
                    }

                    await loadConversations();

                } catch (error) {

                    alert("Unable to delete chat.");
                    console.error(error);

                }
            });

            item.appendChild(title);
            item.appendChild(renameBtn);
            item.appendChild(deleteBtn);

            item.addEventListener("click", () => {
                openConversation(conversation.id);
            });

            historyList.appendChild(item);
        });

    } catch (error) {
        console.error("Conversation error:", error);
    }
}


// Create new chat
async function createNewChat() {

    try {

        const response = await fetch("/new-chat", {
            method: "POST"
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error("Unable to create chat");
        }

        currentConversationId = data.conversation_id;

        sessionStorage.setItem(
            "currentConversationId",
            currentConversationId
        );

        chatBox.innerHTML = "";

        addMessage(
            "Hello! How can I help you today?",
            "bot-message"
        );

        await loadConversations();

    } catch (error) {

        console.error(error);
        alert("Unable to create a new chat.");

    }
}


// Open previous conversation
async function openConversation(conversationId) {

    try {

        const response = await fetch(
            `/chat-history/${conversationId}`
        );

        const chats = await response.json();

        if (!response.ok) {
            throw new Error("Unable to open conversation");
        }

        currentConversationId = conversationId;

        sessionStorage.setItem(
            "currentConversationId",
            conversationId
        );

        chatBox.innerHTML = "";

        if (chats.length === 0) {

            addMessage(
                "Hello! How can I help you today?",
                "bot-message"
            );

        }
        let previousDate = "";
        chats.forEach(chat => {
            const chatDate = new Date(chat.created_at.replace(" ", "T"));
            const dateKey = chatDate.toDateString();
            if (dateKey !== previousDate) {
                addDateSeparator(chat.created_at);
                previousDate = dateKey;
            }
            addMessage(
                chat.message,
                "user-message",
                chat.created_at,
                chat.id
            );
            addMessage(
                chat.reply,
                "bot-message",
                chat.created_at,
                chat.id
            );
        });
        await loadConversations();
    } catch (error) {
        console.error(error);
        alert("Unable to open this conversation.");
    }
}


// Send message
async function sendMessage() {

    const message = userInput.value.trim();

    if (message === "" || sendBtn.disabled) {
        return;
    }

    sendBtn.disabled = true;

    try {
        const editingId=userInput.dataset.editingId;
        if (editingId) {
            sendBtn.textContent="Updating...";
            const response = await fetch(`/edit-message/${editingId}`, {
                method:"POST",
                 headers:{ "Content-Type":"application/json"},
                 body: JSON.stringify({ 
                    message:message
                })
            });
            const data=await response.json();
            if (!response.ok){
                throw new Error(data.error || "Unable to edit message");
            }
            userInput.value="";
            delete userInput.dataset.editingId;
            await openConversation(currentConversationId);
            await loadConversations();
            return;
        }

        if (!currentConversationId) {

            const newResponse = await fetch("/new-chat", {
                method: "POST"
            });

            const newData = await newResponse.json();

            if (!newResponse.ok) {
                throw new Error("Unable to start new chat");
            }

            currentConversationId = newData.conversation_id;

            sessionStorage.setItem(
                "currentConversationId",
                currentConversationId
            );
        }

        userInput.value = "";
        sendBtn.textContent = "Sending...";

        document.getElementById("typing-indicator").style.display = "block";

        const response = await fetch("/chat", {

            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({
                message: message,
                conversation_id: currentConversationId,
                language: responseLanguage.value
            })

        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Something went wrong");
        }
        addMessage(message, "user-message", null, data.history_id);
        addMessage(data.reply, "bot-message", null, data.history_id);

        await loadConversations();

    } catch (error) {

        addMessage(
            "Sorry, something went wrong. Please try again.",
            "bot-message"
        );

        console.error(error);

    } finally {

        sendBtn.disabled = false;
        sendBtn.textContent = "Send";
        delete userInput.dataset.editingId;

        document.getElementById("typing-indicator").style.display = "none";

        userInput.focus();

    }
}


// Clear all history
async function clearAllHistory() {

    const confirmClear = confirm(
        "Are you sure you want to delete all chat history?"
    );

    if (!confirmClear) return;

    try {

        const response = await fetch("/clear-history", {
            method: "DELETE"
        });

        if (!response.ok) {
            throw new Error("Unable to clear history");
        }

        currentConversationId = null;

        sessionStorage.removeItem("currentConversationId");

        chatBox.innerHTML = "";

        addMessage(
            "Hello! How can I help you today?",
            "bot-message"
        );

        await loadConversations();

        alert("All chat history cleared successfully!");

    } catch (error) {

        alert("Unable to clear history.");
        console.error(error);

    }
}


// Initialize dashboard
async function initializeChat() {

    await loadConversations();

    try {

        const response = await fetch("/conversations");
        const conversations = await response.json();

        if (!response.ok) {
            throw new Error("Unable to load conversations");
        }

        const savedId = Number(
            sessionStorage.getItem("currentConversationId")
        );

        const savedChat = conversations.find(
            chat => chat.id === savedId
        );

        if (savedChat) {

            await openConversation(savedChat.id);

        } else if (conversations.length > 0) {

            await openConversation(conversations[0].id);

        } else {

            currentConversationId = null;

            sessionStorage.removeItem("currentConversationId");

        }

    } catch (error) {

        console.error("Initialization error:", error);

    }
}


// Button events
sendBtn.addEventListener("click", sendMessage);

newChatBtn.addEventListener("click", createNewChat);

clearHistoryBtn.addEventListener("click", clearAllHistory);


// Enter key
userInput.addEventListener("keydown", function(event) {

    if (event.key === "Enter") {
        sendMessage();
    }

});


// Start application
initializeChat();
// Dark Mode Toggle
const themeToggle = document.getElementById("theme-toggle");

// Load saved theme
const savedTheme = localStorage.getItem("chatbot-theme");

if (savedTheme === "dark") {
    document.body.classList.add("dark-mode");
    themeToggle.textContent = "☀️";
}

// Toggle theme
themeToggle.addEventListener("click", () => {

    document.body.classList.toggle("dark-mode");

    const isDarkMode = document.body.classList.contains("dark-mode");

    themeToggle.textContent = isDarkMode ? "☀️" : "🌙";

    localStorage.setItem(
        "chatbot-theme",
        isDarkMode ? "dark" : "light"
    );

});
function drawSyntaxLine(line, x, y, doc) {

    const tokens = line.match(
        /\/\/.*|#.*|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b(?:class|public|static|void|int|String|return|if|else|for|while|def|print|import|from|const|let|var|function|new|true|false|null)\b|\b\d+(?:\.\d+)?\b|\s+|[^\s]+/g
    ) || [];

    tokens.forEach(token => {

        if (token.startsWith("//") || token.startsWith("#")) {
            doc.setTextColor(0, 150, 50);
        }
        else if (
            token.startsWith('"') ||
            token.startsWith("'")
        ) {
            doc.setTextColor(190, 75, 0);
        }
        else if (/^\d/.test(token)) {
            doc.setTextColor(130,40,200);
        }
        else if (/^(class|public|static|void|int|String|return|if|else|for|while|def|print|import|from|const|let|var|function|new|true|false|null)$/.test(token)) {
            doc.setTextColor(0, 75, 220);
        }
        else {
            doc.setTextColor(25,35,50);
        }

        doc.text(token, x, y);
        x += doc.getTextWidth(token);
    });

    doc.setTextColor(0, 0, 0);
}
// Download Chat History as PDF
const downloadPdfBtn = document.getElementById("download-pdf-btn");

downloadPdfBtn.addEventListener("click", () => {

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    const margin = 15;
    let y = 20;

    // PDF TITLE
    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);
    doc.text("My AI Assistant - Chat History", margin, y);

    y += 10;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text(
        `Generated on: ${new Date().toLocaleString()}`,
        margin,
        y
    );

    y += 12;

    doc.line(margin, y, pageWidth - margin, y);
    y += 10;

    const messages = chatBox.querySelectorAll(
        ".user-message, .bot-message"
    );

    messages.forEach(message => {

        const role = message.classList.contains("user-message")
            ? "You"
            : "AI Assistant";

        const time =
            message.querySelector(".message-time")?.innerText.trim() || "";

        const clone = message.cloneNode(true);
        clone.querySelectorAll("button").forEach(button => {
            button.remove();
        });
        clone.querySelector(".message-time")?.remove();
        const contentDiv = clone.firstElementChild;
        if (!contentDiv) return;
        const blocks = Array.from(contentDiv.childNodes).map(node => ({
            isCode: node.nodeType === 1 && node.tagName === "PRE",
            text: node.textContent.trim()
        }))
        .filter(block => block.text);
        if (blocks.length === 0) return;
        if (y + 20 > pageHeight - 20) {
            doc.addPage();
            y = 20;
        }
        // ROLE HEADING
        doc.setFont("helvetica", "bold");
        doc.setFontSize(12);
        if (role === "You") {
            doc.setTextColor(37, 99, 235);
        } else {
            doc.setTextColor(22, 163, 74);
        }
        doc.text(role, margin, y);
        doc.setTextColor(0, 0, 0);
        y += 6;
        // MESSAGE TIME
        if (time) {
            doc.setFont("helvetica", "italic");
            doc.setFontSize(9);
            doc.text(time, margin, y);
            y += 6;
        }
        // SEPARATE NORMAL TEXT AND CODE
        blocks.forEach(block => {
            const isCodeBlock = block.isCode;
            if (isCodeBlock) {
                doc.setFont("courier", "normal");
                doc.setFontSize(9);
                doc.setTextColor(40, 60, 80);
            } else {
                doc.setFont("helvetica", "normal");
                doc.setFontSize(11);
                doc.setTextColor(0, 0, 0);
            }
            const lines = doc.splitTextToSize(
                block.text,
                pageWidth - margin * 2
            );
            lines.forEach(line => {
                if (y > pageHeight - 20) {
                    doc.addPage();
                    y = 20;
                }
                if (isCodeBlock) {
                    doc.setFillColor(240, 244, 248);
                    doc.rect(
                        margin - 2,
                        y - 4,
                        pageWidth - margin * 2 + 4,6,
                        "F"
                    );
                }
                if(isCodeBlock) {
                    drawSyntaxLine(line, margin, y, doc);
                } else {
                    doc.text(line, margin, y);
                }
                y += 6;
            });
            y += 4;
        });
        doc.setTextColor(0, 0, 0);
        y += 5;

        doc.line(margin, y, pageWidth - margin, y);
        y += 8;
    });

    // PAGE NUMBERS
    const totalPages = doc.internal.getNumberOfPages();

    for (let i = 1; i <= totalPages; i++) {

        doc.setPage(i);
        doc.setFontSize(9);
        doc.setFont("helvetica", "normal");

        // FOOTER LINE
        doc.setDrawColor(180, 180, 180);
        doc.line(
            margin,
            pageHeight - 15,
            pageWidth - margin,
            pageHeight - 15
        );
        // FOOTER TEXT
        doc.setFontSize(9);
        doc.setTextColor(100, 100, 100);
        doc.text(
            "My AI Assistant",
            margin,
            pageHeight - 8
        );
        doc.text(
            `Page ${i} of ${totalPages}`,
            pageWidth - margin,
            pageHeight - 8,
            { align: "right" }
        );
    }

    doc.save("AI_Chat_History.pdf");
});
// Search Chat History
searchChat.addEventListener("input", () => {

    const searchText = searchChat.value.toLowerCase().trim();

    const conversations = historyList.querySelectorAll(".history-item");

    conversations.forEach((item) => {

        const title = item.textContent.toLowerCase();

        item.style.display = title.includes(searchText)
            ? ""
            : "none";
    });
});
// Voice Input
const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;

if (SpeechRecognition) {

    const recognition = new SpeechRecognition();

    const voiceLanguage = document.getElementById("voice-language");
    recognition.lang = voiceLanguage.value;
    voiceLanguage.addEventListener("change", () => {
        recognition.lang = voiceLanguage.value;
    });
    recognition.continuous = false;
    recognition.interimResults = false;

    voiceBtn.addEventListener("click", () => {
        recognition.lang=voiceLanguage.value;
        console.log("Selected language:",recognition.lang);
        recognition.start();
        voiceBtn.textContent = "🔴 Listening...";
    });

    recognition.onresult = (event) => {
        const transcript = event.results[0][0].transcript;
        userInput.value = transcript;
        voiceBtn.textContent = "🎤";
    };

    recognition.onend = () => {
        voiceBtn.textContent = "🎤";
    };

    recognition.onerror = (event) => {
        console.error("Voice error:", event.error);
        voiceBtn.textContent = "🎤";
        alert("Voice recognition failed. Please try again.");
    };

} else {
    voiceBtn.disabled = true;
    voiceBtn.title = "Voice input is not supported in this browser";
}
// Mobile Sidebar Toggle
const menuToggle = document.getElementById("menu-toggle");
const dashboard = document.querySelector(".dashboard");

menuToggle.addEventListener("click", () => {
    dashboard.classList.toggle("sidebar-open");
});
// Close Mobile Sidebar
const closeSidebar = document.getElementById("close-sidebar");

closeSidebar.addEventListener("click", () => {
    dashboard.classList.remove("sidebar-open");
});