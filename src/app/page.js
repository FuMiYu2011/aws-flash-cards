"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Settings,
  RotateCcw,
  Shuffle,
  X,
} from "lucide-react";

const sampleDeck = [
  {
    id: "sample-1",
    question:
      "A company wants to generate product descriptions from structured catalog data. Which AWS service is purpose-built for building with foundation models?",
    options: [
      { label: "A", text: "Amazon Bedrock" },
      { label: "B", text: "AWS Lambda" },
      { label: "C", text: "Amazon S3" },
      { label: "D", text: "AWS CloudTrail" },
    ],
    answers: ["A"],
    explanation:
      "Amazon Bedrock provides managed access to foundation models and tools for building generative AI applications.",
  },
  {
    id: "sample-2",
    question:
      "Which practices help evaluate a generative AI application before production? Select TWO.",
    options: [
      { label: "A", text: "Use a representative test set" },
      { label: "B", text: "Ignore hallucination risk after launch" },
      { label: "C", text: "Measure output quality against task-specific criteria" },
      { label: "D", text: "Store all prompts in public logs" },
    ],
    answers: ["A", "C"],
    explanation:
      "Representative evaluation data and task-specific metrics help validate quality, safety, and reliability.",
  },
];

function normalizeLabel(value) {
  return value.replace(/[^a-z0-9]/gi, "").toUpperCase();
}

function splitAnswerValues(value, knownLabels) {
  const labels = knownLabels.join("");
  const labelPattern = new RegExp(`(?:^|[^A-Za-z0-9])([${labels}])(?:[^A-Za-z0-9]|$)`, "gi");
  const explicitLabels = [...value.matchAll(labelPattern)]
    .map((match) => match[1].toUpperCase())
    .filter((answer) => knownLabels.includes(answer));

  if (explicitLabels.length > 0) {
    return explicitLabels;
  }

  return value
    .replace(/\b(and|or)\b/gi, ",")
    .split(/[,;/\s]+/)
    .map(normalizeLabel)
    .filter((answer) => knownLabels.includes(answer));
}

function cleanLine(line) {
  return line.replace(/\r/g, "").trim();
}

function parseQuestionBlock(block, index) {
  const lines = block
    .split("\n")
    .map(cleanLine)
    .filter(Boolean);

  const questionLines = [];
  const options = [];
  const answerParts = [];
  const explanationLines = [];
  let section = "question";

  for (const rawLine of lines) {
    const line = rawLine.replace(/^[-*]\s+/, "");
    const partMatch = line.match(/^part\s+\d+[:.)-]/i);
    const optionsHeaderMatch = line.match(/^(options|choices)\s*[:.)-]?$/i);
    const questionMatch = line.match(/^(question|q)\s*\d*[:.)-]?\s*(.*)$/i);
    const answerMatch = line.match(
      /^(correct\s+answers?|answers?|answer|correct)\s*[:.)-]\s*(.*)$/i,
    );
    const explanationMatch = line.match(
      /^(explanation|rationale|reason)\s*[:.)-]\s*(.*)$/i,
    );
    const optionMatch = line.match(/^([A-Ha-h]|\d+)[\s.)-]+(.+)$/);

    if (partMatch) {
      continue;
    }

    if (optionsHeaderMatch) {
      section = "options";
      continue;
    }

    if (questionMatch) {
      section = "question";
      if (questionMatch[2]) questionLines.push(questionMatch[2].trim());
      continue;
    }

    if (answerMatch) {
      section = "answer";
      if (answerMatch[2]) answerParts.push(answerMatch[2].trim());
      continue;
    }

    if (explanationMatch) {
      section = "explanation";
      if (explanationMatch[2]) explanationLines.push(explanationMatch[2].trim());
      continue;
    }

    if (section === "options" && optionMatch) {
      section = "options";
      options.push({
        label: normalizeLabel(optionMatch[1]),
        text: optionMatch[2].trim(),
      });
      continue;
    }

    if (section === "answer") {
      answerParts.push(line);
    } else if (section === "explanation") {
      explanationLines.push(line);
    } else if (section === "options") {
      const isOrderingQuestion = /select\s+and\s+order|order\s+the|sequence/i.test(
        questionLines.join(" "),
      );

      if (options.length > 0 && !isOrderingQuestion) {
        options[options.length - 1].text += ` ${line}`;
      } else {
        options.push({
          label: String(options.length + 1),
          text: line,
        });
      }
    } else {
      questionLines.push(line);
    }
  }

  const answerText = answerParts.join(" ");
  const knownLabels = options.map((option) => option.label);
  const answers = splitAnswerValues(answerText, knownLabels);

  if (!questionLines.length || options.length < 1 || !answers.length) {
    return null;
  }

  return {
    id: `q-${index + 1}`,
    question: questionLines.join(" "),
    options,
    answers: [...new Set(answers)],
    explanation: explanationLines.join(" ") || "No explanation provided.",
  };
}

function parseQuestionBank(text) {
  const normalized = text
    .replace(/\r\n/g, "\n")
    .replace(/\n{2,}(?=(?:Question|Q)\s*\d*[:.)-]?)/gi, "\n\n")
    .trim();

  const blocks = normalized
    .split(/\n{2,}(?=(?:Question|Q)\s*\d*[:.)-]?)/gi)
    .flatMap((block) => block.split(/\n(?=(?:Question|Q)\s*\d+[:.)-]?)/gi))
    .map((block) => block.trim())
    .filter(Boolean);

  return blocks.map(parseQuestionBlock).filter(Boolean);
}

function shuffleCards(cards) {
  const shuffled = [...cards];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

export default function Home() {
  const [cards, setCards] = useState(sampleDeck);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [selectedAnswers, setSelectedAnswers] = useState({});
  const [revealedExplanations, setRevealedExplanations] = useState({});
  const [showSettings, setShowSettings] = useState(false);
  const [fileName, setFileName] = useState("");
  const [parseMessage, setParseMessage] = useState(
    "Sample deck loaded. Upload your .txt question bank when ready.",
  );
  const touchStartX = useRef(null);

  useEffect(() => {
    let isMounted = true;

    async function loadDefaultDeck() {
      try {
        const response = await fetch("/AWS-Gen_AI-Prep.txt");
        if (!response.ok) return;

        const text = await response.text();
        const parsed = parseQuestionBank(text);
        if (!isMounted || parsed.length === 0) return;

        setCards(parsed);
        setActiveIndex(0);
        setIsFlipped(false);
        setSelectedAnswers({});
        setRevealedExplanations({});
        setFileName("AWS-Gen_AI-Prep.txt");
        setParseMessage(
          `Default deck loaded with ${parsed.length} question${parsed.length === 1 ? "" : "s"}.`,
        );
      } catch {
        if (isMounted) {
          setParseMessage(
            "Sample deck loaded. Upload your .txt question bank when ready.",
          );
        }
      }
    }

    loadDefaultDeck();

    return () => {
      isMounted = false;
    };
  }, []);

  const activeCard = cards[activeIndex];
  const currentSelections = selectedAnswers[activeCard.id] || [];
  const isExplanationRevealed = Boolean(revealedExplanations[activeCard.id]);
  const progress = useMemo(
    () => `${activeIndex + 1} / ${cards.length}`,
    [activeIndex, cards.length],
  );

  function moveTo(index) {
    const nextIndex = (index + cards.length) % cards.length;
    setActiveIndex(nextIndex);
    setIsFlipped(false);
  }

  function toggleAnswer(label) {
    setSelectedAnswers((current) => {
      const currentCardSelections = current[activeCard.id] || [];
      const isSelected = currentCardSelections.includes(label);
      const nextSelections =
        activeCard.answers.length > 1
          ? isSelected
            ? currentCardSelections.filter((answer) => answer !== label)
            : [...currentCardSelections, label]
          : [label];

      const hasEveryCorrectAnswer = activeCard.answers.every((answer) =>
        nextSelections.includes(answer),
      );
      const hasOnlyCorrectAnswers = nextSelections.every((answer) =>
        activeCard.answers.includes(answer),
      );

      if (hasEveryCorrectAnswer && hasOnlyCorrectAnswers) {
        setRevealedExplanations((revealed) => ({
          ...revealed,
          [activeCard.id]: true,
        }));
      }

      return {
        ...current,
        [activeCard.id]: nextSelections,
      };
    });
  }

  function handleFileUpload(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseQuestionBank(String(reader.result || ""));
      if (parsed.length === 0) {
        setParseMessage(
          "No valid questions found. Check for Question, A/B/C options, Answer, and Explanation labels.",
        );
        return;
      }

      setCards(parsed);
      setActiveIndex(0);
      setIsFlipped(false);
      setSelectedAnswers({});
      setRevealedExplanations({});
      setFileName(file.name);
      setParseMessage(
        `Loaded ${parsed.length} question${parsed.length === 1 ? "" : "s"} from ${file.name}.`,
      );
    };
    reader.readAsText(file);
  }

  function handleShuffle() {
    setCards((currentCards) => shuffleCards(currentCards));
    setActiveIndex(0);
    setIsFlipped(false);
  }

  function handleTouchStart(event) {
    touchStartX.current = event.touches[0].clientX;
  }

  function handleTouchEnd(event) {
    if (touchStartX.current === null) return;
    const delta = event.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;

    if (Math.abs(delta) < 45) return;
    if (delta < 0) moveTo(activeIndex + 1);
    if (delta > 0) moveTo(activeIndex - 1);
  }

  return (
    <main className="min-h-screen bg-[#f7f3ea] text-[#171717]">
      <div className="mx-auto flex min-h-screen w-full max-w-4xl flex-col px-4 py-5 sm:px-6 lg:px-8">
        <header className="flex items-start justify-between gap-4 pb-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#5b6f50]">
              AWS GenAI Cert
            </p>
            <h1 className="mt-1 text-2xl font-bold leading-tight sm:text-4xl">
              Flashcard Study
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="flex h-11 w-11 items-center justify-center rounded-md border border-[#cfc6b6] bg-white text-[#243128] shadow-sm transition active:scale-95"
              onClick={() => setShowSettings((value) => !value)}
              aria-expanded={showSettings}
              aria-controls="deck-settings"
              aria-label="Deck settings"
              title="Settings"
            >
              <Settings size={21} strokeWidth={2.5} />
            </button>
            <div className="rounded-full bg-[#243128] px-4 py-2 text-sm font-semibold text-white">
              {progress}
            </div>
          </div>
        </header>

        {showSettings && (
          <section
            id="deck-settings"
            className="mb-4 rounded-lg border border-[#ded6c7] bg-white p-3 shadow-sm"
          >
            <label className="flex min-h-16 cursor-pointer items-center justify-between gap-3 rounded-md border border-dashed border-[#9aae8e] bg-[#fbfaf6] px-4 py-3">
              <span>
                <span className="block text-base font-semibold">
                  Upload question bank
                </span>
                <span className="block text-sm text-[#68635a]">
                  {fileName || "TXT format, parsed locally in your browser"}
                </span>
              </span>
              <span className="rounded-md bg-[#5b6f50] px-4 py-3 text-sm font-bold text-white">
                Choose
              </span>
              <input
                className="sr-only"
                type="file"
                accept=".txt,text/plain"
                onChange={handleFileUpload}
              />
            </label>
            <p className="mt-2 text-sm leading-5 text-[#68635a]">
              {parseMessage}
            </p>
          </section>
        )}

        <section
          className="relative flex flex-1 touch-pan-y select-none items-stretch"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <div
            className="group relative grid w-full rounded-lg text-left outline-none"
          >
            <div className="grid min-h-[520px] w-full rounded-lg border border-[#d8cfbf] bg-white p-5 shadow-xl transition duration-200 active:scale-[0.99] sm:min-h-[560px] sm:p-7">
              {!isFlipped ? (
                <div className="flex h-full flex-col">
                  <div className="mb-4 flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#edf2e8] px-3 py-1 text-xs font-bold uppercase tracking-wide text-[#46583d]">
                      Front
                    </span>
                    {activeCard.answers.length > 1 && (
                      <span className="rounded-full bg-[#fff0c2] px-3 py-1 text-xs font-bold uppercase tracking-wide text-[#735b00]">
                        Multi-select
                      </span>
                    )}
                  </div>
                  <h2 className="text-xl font-bold leading-8 sm:text-2xl sm:leading-9">
                    {activeCard.question}
                  </h2>
                  <div className="mt-6 grid gap-3">
                    {activeCard.options.map((option, optionIndex) => {
                      const isSelected = currentSelections.includes(option.label);
                      const isCorrect = activeCard.answers.includes(option.label);
                      const feedbackClass = !isSelected
                        ? "border-[#e3dccf] bg-[#fbfaf6]"
                        : isCorrect
                          ? "border-[#2f8f4e] bg-[#e7f6ec]"
                          : "border-[#cf3f35] bg-[#fff0ee]";
                      const labelClass = !isSelected
                        ? "bg-[#243128] text-white"
                        : isCorrect
                          ? "bg-[#2f8f4e] text-white"
                          : "bg-[#cf3f35] text-white";

                      return (
                        <button
                          type="button"
                          key={`${activeCard.id}-${option.label}-${optionIndex}`}
                          className={`flex min-h-16 w-full gap-3 rounded-lg border p-4 text-left transition active:scale-[0.99] ${feedbackClass}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            toggleAnswer(option.label);
                          }}
                          aria-pressed={isSelected}
                        >
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-sm font-bold ${labelClass}`}
                          >
                            {isSelected ? (
                              isCorrect ? (
                                <Check size={18} strokeWidth={3} />
                              ) : (
                                <X size={18} strokeWidth={3} />
                              )
                            ) : (
                              option.label
                            )}
                          </span>
                          <span className="text-base leading-7 text-[#26221b]">
                            {option.text}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {isExplanationRevealed && (
                    <div className="mt-5 rounded-lg bg-[#243128] p-4 text-white">
                      <h3 className="text-sm font-bold uppercase tracking-wide text-[#c8d9bf]">
                        Explanation
                      </h3>
                      <p className="mt-2 text-base leading-7">
                        {activeCard.explanation}
                      </p>
                    </div>
                  )}
                  <p className="mt-auto pt-5 text-center text-sm font-semibold text-[#68635a]">
                    {activeCard.answers.length > 1
                      ? "Select all correct answers for the explanation"
                      : "Pick the correct answer for the explanation"}
                  </p>
                </div>
              ) : (
                <div className="flex h-full flex-col">
                  <div className="mb-4 flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#243128] px-3 py-1 text-xs font-bold uppercase tracking-wide text-white">
                      Back
                    </span>
                    {activeCard.answers.length > 1 && (
                      <span className="rounded-full bg-[#fff0c2] px-3 py-1 text-xs font-bold uppercase tracking-wide text-[#735b00]">
                        Select {activeCard.answers.length}
                      </span>
                    )}
                  </div>
                  <h2 className="text-lg font-bold text-[#5b6f50]">
                    Correct answer{activeCard.answers.length > 1 ? "s" : ""}
                  </h2>
                  <div className="mt-4 grid gap-3">
                    {activeCard.options.map((option, optionIndex) => {
                      const isCorrect = activeCard.answers.includes(option.label);
                      return (
                        <div
                          key={`${activeCard.id}-${option.label}-${optionIndex}`}
                          className={`flex gap-3 rounded-lg border p-4 ${
                            isCorrect
                              ? "border-[#5b6f50] bg-[#edf2e8]"
                              : "border-[#e3dccf] bg-[#fbfaf6] opacity-65"
                          }`}
                        >
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-sm font-bold ${
                              isCorrect
                                ? "bg-[#5b6f50] text-white"
                                : "bg-[#ddd5c7] text-[#5d574f]"
                            }`}
                          >
                            {option.label}
                          </span>
                          <span className="text-base leading-7 text-[#26221b]">
                            {option.text}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-6 rounded-lg bg-[#243128] p-4 text-white">
                    <h3 className="text-sm font-bold uppercase tracking-wide text-[#c8d9bf]">
                      Explanation
                    </h3>
                    <p className="mt-2 text-base leading-7">
                      {activeCard.explanation}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        <nav className="sticky bottom-0 -mx-4 mt-4 bg-[#f7f3ea]/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:px-0">
          <div className="mx-auto grid max-w-sm grid-cols-4 gap-3">
            <button
              type="button"
              className="flex min-h-14 items-center justify-center rounded-md border border-[#cfc6b6] bg-white text-[#243128] shadow-sm transition active:scale-95"
              onClick={() => moveTo(activeIndex - 1)}
              aria-label="Previous card"
              title="Previous"
            >
              <ChevronLeft size={24} strokeWidth={2.6} />
            </button>
            <button
              type="button"
              className="flex min-h-14 items-center justify-center rounded-md bg-[#243128] text-white shadow-sm transition active:scale-95"
              onClick={() => setIsFlipped((value) => !value)}
              aria-label={isFlipped ? "Show question" : "Show answer"}
              title={isFlipped ? "Show question" : "Show answer"}
            >
              {isFlipped ? (
                <RotateCcw size={22} strokeWidth={2.6} />
              ) : (
                <Eye size={23} strokeWidth={2.6} />
              )}
            </button>
            <button
              type="button"
              className="flex min-h-14 items-center justify-center rounded-md border border-[#cfc6b6] bg-white text-[#243128] shadow-sm transition active:scale-95"
              onClick={handleShuffle}
              aria-label="Shuffle deck"
              title="Shuffle"
            >
              <Shuffle size={22} strokeWidth={2.6} />
            </button>
            <button
              type="button"
              className="flex min-h-14 items-center justify-center rounded-md bg-[#5b6f50] text-white shadow-sm transition active:scale-95"
              onClick={() => moveTo(activeIndex + 1)}
              aria-label="Next card"
              title="Next"
            >
              <ChevronRight size={24} strokeWidth={2.6} />
            </button>
          </div>
        </nav>
      </div>
    </main>
  );
}
