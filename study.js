const topicInput = document.getElementById("study-topic");
const resultBox = document.getElementById("study-result");
const loading = document.getElementById("study-loading");
const downloadBtn = document.getElementById("download-study-pdf");

const studyButtons = document.querySelectorAll(
    ".study-options button"
);
let totalQuizScore=0;
let totalQuestions=0;
let previousQuizQuestions=[];


// INTERACTIVE QUIZ FUNCTION

function renderQuiz(quizData) {

    resultBox.innerHTML = "";

    const questions = quizData.questions;
    previousQuizQuestions.push(...questions.map(q => q.question));
    const selectedAnswers = [];

    questions.forEach((question, index) => {

        const questionDiv = document.createElement("div");
        questionDiv.className = "quiz-question";

        questionDiv.style.padding = "15px";
        questionDiv.style.marginBottom = "15px";
        questionDiv.style.border = "1px solid #ccc";
        questionDiv.style.borderRadius = "10px";

        const heading = document.createElement("h3");

        heading.textContent =
            `Question ${index + 1}: ${question.question}`;

        questionDiv.appendChild(heading);

        question.options.forEach(option => {

            const label = document.createElement("label");

            label.style.display = "block";
            label.style.padding = "8px";

            const radio = document.createElement("input");

            radio.type = "radio";
            radio.name = `question-${index}`;
            radio.value = option;

            radio.addEventListener("change", () => {
                selectedAnswers[index] = option;
            });

            label.appendChild(radio);
            label.append(" " + option);

            questionDiv.appendChild(label);
        });

        resultBox.appendChild(questionDiv);
    });


    // SUBMIT QUIZ BUTTON

    const submitBtn = document.createElement("button");

    submitBtn.textContent = "Submit Quiz";
    submitBtn.type = "button";

    resultBox.appendChild(submitBtn);


    submitBtn.addEventListener("click", () => {

        let score = 0;

        questions.forEach((question, index) => {

            const questionDiv =
                resultBox.querySelectorAll(".quiz-question")[index];

            const labels = questionDiv.querySelectorAll("label");

            const isCorrect =
                selectedAnswers[index] === question.answer;

            if (isCorrect) {
                score++;

                questionDiv.style.border =
                    "3px solid #16a34a";

                questionDiv.style.backgroundColor =
                    "#dcfce7";

            } else {

                questionDiv.style.border =
                    "3px solid #dc2626";

                questionDiv.style.backgroundColor =
                    "#fee2e2";
            }


            // HIGHLIGHT CORRECT AND WRONG OPTIONS

            labels.forEach(label => {

                const radio = label.querySelector("input");

                if (radio.value === question.answer) {

                    label.style.color = "#15803d";
                    label.style.fontWeight = "bold";

                }

                if (
                    radio.checked &&
                    radio.value !== question.answer
                ) {

                    label.style.color = "#dc2626";
                    label.style.fontWeight = "bold";

                }

                radio.disabled = true;
            });

        });
        totalQuizScore+=score;
        totalQuestions+=questions.length;


        // DISPLAY SCORE

        const result = document.createElement("h2");

        result.textContent =
            `Your Total Score: ${totalQuizScore}/${totalQuestions}`;

        result.style.marginTop = "20px";

        resultBox.appendChild(result);


        // DISPLAY EXPLANATIONS

        questions.forEach((question, index) => {

            const explanation = document.createElement("p");

            explanation.textContent =
                `Q${index + 1}. Correct Answer: ${question.answer}. ${question.explanation}`;

            resultBox.appendChild(explanation);

        });
        const continueBtn = document.createElement("button");
        continueBtn.textContent = "Continue Quiz";
        continueBtn.type = "button";
        resultBox.appendChild(continueBtn);
        continueBtn.addEventListener("click",()=>{
            generateMoreQuiz();
        })

        submitBtn.disabled = true;

    });

}
async function generateMoreQuiz() {
    const topic = topicInput.value.trim();

    loading.textContent = "Generating 5 new questions...";

    try {
        const response = await fetch("/study-generate", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                topic: topic,
                mode: "quiz",
                previous_questions: previousQuizQuestions
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Quiz generation failed");
        }

        renderQuiz(data.result);

    } catch (error) {
        console.error(error);
        alert(error.message);
    } finally {
        loading.textContent = "";
    }
}


// GENERATE STUDY CONTENT

studyButtons.forEach(button => {

    button.addEventListener("click", async () => {

        const topic = topicInput.value.trim();
        const mode = button.dataset.mode;
        if (mode === "quiz") {
            totalQuizScore = 0;
            totalQuestions = 0;
            previousQuizQuestions = [];
        }

        if (!topic) {

            alert("Please enter a topic first.");
            topicInput.focus();

            return;
        }

        studyButtons.forEach(btn => btn.disabled = true);

        loading.textContent = "Generating study content...";

        resultBox.textContent = "";

        downloadBtn.style.display = "none";


        try {

            const response = await fetch("/study-generate", {

                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    topic: topic,
                    mode: mode,
                    previous_questions: previousQuizQuestions
                })

            });

            const data = await response.json();

            if (!response.ok) {

                throw new Error(
                    data.error || "Generation failed"
                );

            }


            if (mode === "quiz") {

                renderQuiz(data.result);

            } else {

                resultBox.innerHTML =
                    DOMPurify.sanitize(
                        marked.parse(data.result)
                    );

            }

            downloadBtn.style.display = "inline-block";


        } catch (error) {

            console.error("Study Mode Error:", error);

            resultBox.textContent = error.message;


        } finally {

            loading.textContent = "";

            studyButtons.forEach(btn => btn.disabled = false);

        }

    });

});


// DOWNLOAD STUDY MATERIAL AS PDF

downloadBtn.addEventListener("click", () => {

    const { jsPDF } = window.jspdf;

    const doc = new jsPDF();

    const topic =
        topicInput.value.trim() || "Study Material";

    const rawContent = resultBox.innerText;

    const content = rawContent
        .replace(/^#{1,6}\s+/gm, "")
        .replace(/\*\*(.*?)\*\*/g, "$1")
        .replace(/\*(.*?)\*/g, "$1")
        .replace(/__(.*?)__/g, "$1")
        .replace(/~~(.*?)~~/g, "$1")
        .replace(/`(.*?)`/g, "$1");

    const pageWidth = doc.internal.pageSize.getWidth();

    const pageHeight = doc.internal.pageSize.getHeight();

    const margin = 15;


    // OPTIONAL COVER PAGE

    const includeCover =
        document.getElementById("include-cover").checked;

    if (includeCover) {

        doc.setFillColor(30, 90, 160);

        doc.rect(
            0, 0, pageWidth, pageHeight, "F"
        );

        doc.setTextColor(255, 255, 255);

        doc.setFont("helvetica", "bold");

        doc.setFontSize(28);

        const titleText = "AI STUDY NOTES";

        const titleWidth =
            doc.getTextWidth(titleText);

        doc.text(
            titleText,
            (pageWidth - titleWidth) / 2,
            75
        );

        doc.setFontSize(16);

        doc.setFont("helvetica", "normal");

        doc.text(
            topic,
            pageWidth / 2,
            105,
            { align: "center" }
        );

        doc.setFontSize(12);

        doc.text(
            `Generated on: ${new Date().toLocaleDateString()}`,
            pageWidth / 2,
            145,
            { align: "center" }
        );

        doc.addPage();

        doc.setTextColor(0, 0, 0);

    }


    // DOCUMENT TITLE

    doc.setFont("helvetica", "bold");

    doc.setFontSize(18);

    doc.text(
        `Study Notes: ${topic}`,
        margin,
        20
    );


    // GENERATED DATE

    doc.setFont("helvetica", "normal");

    doc.setFontSize(10);

    doc.text(
        `Generated on: ${new Date().toLocaleDateString()}`,
        margin,
        28
    );


    // DIVIDER

    doc.line(
        margin,
        33,
        pageWidth - margin,
        33
    );


    // STUDY CONTENT

    doc.setFontSize(11);

    const lines = doc.splitTextToSize(
        content,
        pageWidth - margin * 2
    );

    let y = 43;

    lines.forEach(line => {

        if (y > pageHeight - 20) {

            doc.addPage();

            y = 20;

        }

        if (/^\d+\.\s/.test(line)) {

            doc.setFont("helvetica", "bold");

            doc.setTextColor(30, 90, 160);

        } else {

            doc.setFont("helvetica", "normal");

            doc.setTextColor(0, 0, 0);

        }

        doc.text(line, margin, y);

        y += 6;

    });

    doc.setFont("helvetica", "normal");


    // PAGE NUMBERS

    const totalPages =
        doc.internal.getNumberOfPages();

    for (let i = 1; i <= totalPages; i++) {

        doc.setPage(i);

        doc.setFontSize(9);

        doc.text(
            `Page ${i} of ${totalPages}`,
            pageWidth - margin,
            pageHeight - 8,
            { align: "right" }
        );

    }


    // SAVE PDF

    const fileName =
        topic.replace(/[^\w-]/g, "_");

    doc.save(`${fileName}-Study.pdf`);

});