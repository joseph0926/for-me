import { AnimatePresence, motion } from "motion/react";
import { type FormEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";

import { career, email, longBio, now, person, shortBio } from "./data";
import { heightChange, rowOpen, textChange, underlineMove } from "./motion";

type BioLength = "short" | "long";

// 주소의 ?bio=long으로 긴 소개를 바로 연다. 바꿀 때도 주소에 남겨 새로 고쳐도 같은 길이로 보인다.
function readBioLength(): BioLength {
  return new URLSearchParams(window.location.search).get("bio") === "long" ? "long" : "short";
}

function writeBioLength(length: BioLength) {
  const url = new URL(window.location.href);
  if (length === "long") url.searchParams.set("bio", "long");
  else url.searchParams.delete("bio");
  window.history.replaceState(null, "", url);
}

export function App() {
  return (
    <main className="mx-auto w-full max-w-[600px] px-5 pt-14 pb-24 sm:pt-24">
      <header>
        <h1 className="font-title text-[32px] leading-tight font-bold sm:text-[40px]">{person.name}</h1>
        <p className="mt-2 text-[15px] text-muted">{person.line}</p>
      </header>
      <Bio />
      <Now />
      <Career />
      <Contact />
    </main>
  );
}

function SectionTitle({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="font-title text-[20px] leading-snug font-bold">
      {children}
    </h2>
  );
}

function Paragraphs({ items }: { items: string[] }) {
  return (
    <div className="space-y-5 text-[17px] leading-[1.85]">
      {items.map((text) => (
        <p key={text.slice(0, 24)}>{text}</p>
      ))}
    </div>
  );
}

// r8: '소개' 줄 오른쪽의 짧게, 길게 고르기와 같은 자리에서 바뀌는 소개 글
function Bio() {
  const [length, setLength] = useState<BioLength>(readBioLength);

  function choose(next: BioLength) {
    setLength(next);
    writeBioLength(next);
  }

  return (
    <section aria-labelledby="bio-title" className="mt-12">
      <div className="flex items-end justify-between border-b border-line">
        <h2 id="bio-title" className="pb-2 text-[14px] text-muted">
          소개
        </h2>
        <div role="group" aria-label="소개 길이" className="flex gap-4">
          {(
            [
              ["short", "짧게"],
              ["long", "길게"],
            ] as const
          ).map(([value, label]) => {
            const selected = length === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={selected}
                onClick={() => choose(value)}
                className={`relative pb-2 text-[14px] transition-colors duration-[120ms] ${selected ? "text-ink" : "text-muted hover:text-ink"}`}
              >
                {label}
                {selected && (
                  <motion.span
                    layoutId="bio-underline"
                    transition={underlineMove}
                    className="absolute inset-x-0 -bottom-px h-[2px] bg-accent"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>
      <AutoHeight>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={length}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={textChange}
            className="pt-6"
          >
            <Paragraphs items={length === "long" ? longBio : shortBio} />
          </motion.div>
        </AnimatePresence>
      </AutoHeight>
    </section>
  );
}

// 안의 글 높이를 재서 바깥 칸의 높이를 따라가게 한다. 짧게와 길게를 바꿀 때 칸이 늘거나 준다.
function AutoHeight({ children }: { children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | "auto">("auto");

  useLayoutEffect(() => {
    const element = inner.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <motion.div initial={false} animate={{ height }} transition={heightChange} className="relative overflow-hidden">
      <div ref={inner}>{children}</div>
    </motion.div>
  );
}

// r3: 갱신한 날과 있는 곳 한 줄, 짧은 문단
function Now() {
  return (
    <section aria-labelledby="now-title" className="mt-16">
      <SectionTitle id="now-title">지금 하는 일</SectionTitle>
      <p className="mt-2 text-[14px] text-muted">
        {now.updated}에 고침, {now.place}에서
      </p>
      <div className="mt-5">
        <Paragraphs items={now.paragraphs} />
      </div>
    </section>
  );
}

// r1: 세로선 위 점으로 이은 연표. 최신이 위
function Career() {
  return (
    <section aria-labelledby="career-title" className="mt-16">
      <SectionTitle id="career-title">경력</SectionTitle>
      <p className="mt-2 text-[17px] leading-[1.85]">지난 몇 년 동안 한 일입니다.</p>
      <ol className="relative mt-6 ml-[5px] border-l border-line">
        {career.map((item) => (
          <li key={item.company} className="relative pb-8 pl-6 last:pb-0">
            <span
              aria-hidden
              className="absolute top-[9px] -left-[5.5px] size-[10px] rounded-full border-2 border-muted bg-[var(--surface)]"
            />
            <h3 className="text-[17px] leading-snug">
              {item.role}, <span className="font-title font-bold">{item.company}</span>
            </h3>
            <p className="mt-1 text-[14px] text-muted">{item.period}</p>
            <p className="mt-2 text-[15px] leading-[1.75]">{item.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

type Subscription = "closed" | "open" | "done";

// r5: 줄마다 왼쪽 항목 이름, 오른쪽 값이나 링크, 줄 사이 가는 선
function Contact() {
  const [subscription, setSubscription] = useState<Subscription>("closed");
  const [subscribedTo, setSubscribedTo] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);

  // 취소나 Esc로 입력 칸을 닫으면 칸과 함께 초점도 사라지므로, 다시 나타난 '구독'으로 초점을 돌려준다
  useEffect(() => {
    if (subscription === "closed" && returnFocus.current) {
      returnFocus.current = false;
      trigger.current?.focus();
    }
  }, [subscription]);

  return (
    <section aria-labelledby="contact-title" className="mt-16">
      <SectionTitle id="contact-title">연락</SectionTitle>
      <div className="mt-4 border-t border-line text-[15px]">
        <div className="flex items-baseline justify-between gap-4 border-b border-line py-3">
          <span className="text-muted">이메일</span>
          <span>
            <a
              href={`mailto:${email}`}
              className="underline decoration-1 underline-offset-4 transition-colors duration-[120ms] hover:text-accent"
            >
              {email}
            </a>
          </span>
        </div>
        <div className="border-b border-line">
          <div className="flex items-baseline justify-between gap-4 py-3">
            <span className="text-muted">소식지</span>
            <span className="text-right">
              {subscription === "done" ? (
                <span>구독했습니다</span>
              ) : subscription === "closed" ? (
                <button
                  ref={trigger}
                  type="button"
                  aria-expanded={false}
                  onClick={() => setSubscription("open")}
                  className="underline decoration-1 underline-offset-4 transition-colors duration-[120ms] hover:text-accent"
                >
                  구독
                </button>
              ) : null}
            </span>
          </div>
          <AnimatePresence initial={false}>
            {subscription === "open" && (
              <motion.div
                key="form"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ height: rowOpen, opacity: textChange }}
                className="overflow-hidden"
              >
                <NewsletterForm
                  onCancel={() => {
                    returnFocus.current = true;
                    setSubscription("closed");
                  }}
                  onDone={(address) => {
                    setSubscribedTo(address);
                    setSubscription("done");
                  }}
                />
              </motion.div>
            )}
            {subscription === "done" && (
              <motion.p
                key="done"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                transition={{ height: rowOpen, opacity: textChange }}
                role="status"
                className="overflow-hidden text-[14px] text-muted"
              >
                <span className="block pb-3">첫 편지는 12월에 {subscribedTo} 주소로 보냅니다.</span>
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const helper = "한 달에 한 번, 쓴 글을 모아 보냅니다.";
const invalid = "이메일 주소를 확인해 주세요.";

// tastepin 입력 필드: 라벨은 칸 위에 늘 두고, 칸 아래 도움말이 같은 자리에서 오류 문구로 바뀐다.
// 입력하는 동안 400ms 쉬면 검사하고, 구독을 누를 때 한 번 더 검사한다.
function NewsletterForm({ onCancel, onDone }: { onCancel: () => void; onDone: (address: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState(false);

  useEffect(() => {
    input.current?.focus();
  }, []);

  useEffect(() => {
    const address = value.trim();
    if (address === "") {
      setError(false);
      return;
    }
    const timer = window.setTimeout(() => setError(!emailPattern.test(address)), 400);
    return () => window.clearTimeout(timer);
  }, [value]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const address = value.trim();
    if (!emailPattern.test(address)) {
      setError(true);
      input.current?.focus();
      return;
    }
    onDone(address);
  }

  return (
    <form
      id="newsletter-form"
      noValidate
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key === "Escape") onCancel();
      }}
      className="pb-4"
    >
      <label htmlFor="newsletter-email" className="block pb-1.5 text-[13px]">
        받을 이메일
      </label>
      <div className="flex gap-2">
        <input
          ref={input}
          id="newsletter-email"
          type="email"
          inputMode="email"
          autoComplete="email"
          value={value}
          aria-invalid={error}
          aria-describedby="newsletter-message"
          onChange={(event) => setValue(event.target.value)}
          className={`h-10 min-w-0 flex-1 rounded-work border bg-transparent px-3 text-[15px] transition-[border-color,box-shadow] duration-150 focus:shadow-[inset_0_0_0_1px_var(--field-edge)] ${error ? "border-[var(--danger)] [--field-edge:var(--danger)]" : "border-line focus:border-accent [--field-edge:var(--accent)]"}`}
        />
        <button
          type="submit"
          className="h-10 shrink-0 rounded-work bg-accent px-4 text-[15px] text-[var(--on-accent)] transition-[filter,scale] duration-[120ms] hover:brightness-[0.88] active:scale-[0.97]"
        >
          구독
        </button>
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-4 text-[14px]">
        <div id="newsletter-message" aria-live="polite" className="relative min-h-[1.5em] flex-1">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.p
              key={error ? "error" : "helper"}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={textChange}
              className={error ? "text-[var(--danger)]" : "text-muted"}
            >
              {error ? invalid : helper}
            </motion.p>
          </AnimatePresence>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="shrink-0 text-muted underline decoration-1 underline-offset-4 transition-colors duration-[120ms] hover:text-ink"
        >
          취소
        </button>
      </div>
    </form>
  );
}
