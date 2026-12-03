import {
  AnimatePresence,
  type MotionValue,
  motion,
  useInView,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from "motion/react";
import {
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import {
  card,
  career,
  email,
  longBio,
  now,
  person,
  shortBio,
  statement,
} from "./data";
import {
  cardEnter,
  cardFlip,
  cardTilt,
  heightChange,
  heroLine,
  heroStagger,
  reveal,
  rowOpen,
  textChange,
  underlineMove,
} from "./motion";

type BioLength = "short" | "long";

// 주소의 ?bio=long으로 긴 소개를 바로 연다. 바꿀 때도 주소에 남겨 새로 고쳐도 같은 길이로 보인다.
function readBioLength(): BioLength {
  return new URLSearchParams(window.location.search).get("bio") === "long"
    ? "long"
    : "short";
}

function writeBioLength(length: BioLength) {
  const url = new URL(window.location.href);
  if (length === "long") url.searchParams.set("bio", "long");
  else url.searchParams.delete("bio");
  window.history.replaceState(null, "", url);
}

export function App() {
  return (
    <>
      <Hero />
      <main className="mx-auto w-full max-w-[640px] px-5 pt-20 pb-28 sm:pt-28">
        <Bio />
        <Now />
        <Career />
      </main>
      <Contact />
    </>
  );
}

// 첫 화면(사용자 피드백 뒤 다시 설계). r2의 어두운 첫 화면, r6의 큰 문장과 그 뒤의 큰 원,
// r12의 기울인 물체를 한 장면으로 묶었다. 내리면 명함이 뒤로 눕고 문장은 반대로 흘러 화면이 깊어진다.
function Hero() {
  const hero = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: hero,
    offset: ["start start", "end start"],
  });
  const cardLean = useTransform(scrollYProgress, [0, 1], [0, 38]);
  const cardRise = useTransform(scrollYProgress, [0, 1], [0, -140]);
  const textDrift = useTransform(scrollYProgress, [0, 1], [0, 120]);
  const discGrow = useTransform(scrollYProgress, [0, 1], [1, 1.45]);

  return (
    <header ref={hero} className="band-dark relative overflow-hidden">
      <div className="mx-auto grid min-h-[100svh] w-full max-w-[1200px] items-center gap-12 px-5 py-20 sm:px-10 lg:grid-cols-[1.15fr_1fr]">
        <motion.div
          style={reduce ? undefined : { y: textDrift }}
          className="relative z-10"
        >
          <h1 className="font-title text-[29px] leading-[1.2] font-bold sm:text-[52px] sm:whitespace-nowrap xl:text-[58px]">
            {statement.map((line, index) => (
              <span
                key={line}
                className={`block overflow-hidden pb-[0.06em] ${index % 2 === 1 ? "pl-[0.8em] sm:pl-[1.1em]" : ""}`}
              >
                <motion.span
                  className="block"
                  initial={reduce ? false : { y: "110%" }}
                  animate={{ y: "0%" }}
                  transition={{ ...heroLine, delay: 0.1 + index * heroStagger }}
                >
                  {line}
                </motion.span>
              </span>
            ))}
          </h1>
        </motion.div>
        <div className="relative grid place-items-center py-6 lg:py-0">
          <motion.div
            aria-hidden
            style={reduce ? undefined : { scale: discGrow }}
            className="absolute size-[300px] sm:size-[460px]"
          >
            <motion.div
              initial={reduce ? false : { scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ ...heroLine, delay: 0.2 }}
              className="size-full rounded-full bg-[#8a4b22]"
            />
          </motion.div>
          <motion.div
            style={reduce ? undefined : { y: cardRise }}
            className="relative"
          >
            <BusinessCard lean={cardLean} />
          </motion.div>
        </div>
      </div>
    </header>
  );
}

// 명함(사용자 피드백의 3D 요청). 기법은 React Bits의 Tilted Card(커서 쪽으로 기울기, 반사광, 뒷면)와
// Aceternity의 3D Card Effect(안쪽 요소를 translateZ로 띄우기)에서 읽고 motion으로 다시 썼다.
function BusinessCard({ lean }: { lean: MotionValue<number> }) {
  const reduce = useReducedMotion();
  const [flipped, setFlipped] = useState(false);
  const [hovering, setHovering] = useState(false);
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const tiltX = useSpring(
    useTransform(pointerY, [-0.5, 0.5], [14, -14]),
    cardTilt,
  );
  const tiltY = useSpring(
    useTransform(pointerX, [-0.5, 0.5], [-18, 18]),
    cardTilt,
  );
  const rotateX = useTransform(() => tiltX.get() + lean.get());
  const glareX = useTransform(pointerX, [-0.5, 0.5], [0, 100]);
  const glareY = useTransform(pointerY, [-0.5, 0.5], [0, 100]);
  const glare = useMotionTemplate`radial-gradient(circle at ${glareX}% ${glareY}%, rgba(255,255,255,0.55), rgba(255,255,255,0) 55%)`;

  function track(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse") return;
    const box = event.currentTarget.getBoundingClientRect();
    pointerX.set((event.clientX - box.left) / box.width - 0.5);
    pointerY.set((event.clientY - box.top) / box.height - 0.5);
  }

  function release() {
    setHovering(false);
    pointerX.set(0);
    pointerY.set(0);
  }

  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setFlipped((value) => !value);
    }
  }

  return (
    <div className="flex flex-col items-center gap-5">
      <motion.div
        initial={reduce ? false : { opacity: 0, y: 80, rotateX: 55 }}
        animate={{ opacity: 1, y: 0, rotateX: 0 }}
        transition={cardEnter}
        style={{ perspective: 1100 }}
      >
        <motion.div
          role="button"
          tabIndex={0}
          aria-pressed={flipped}
          aria-label={flipped ? "명함 앞면 보기" : "명함 뒷면 보기"}
          onClick={() => setFlipped((value) => !value)}
          onKeyDown={onKey}
          onPointerEnter={(event) =>
            event.pointerType === "mouse" && setHovering(true)
          }
          onPointerMove={track}
          onPointerLeave={release}
          style={
            reduce
              ? { transformStyle: "preserve-3d" }
              : { rotateX, rotateY: tiltY, transformStyle: "preserve-3d" }
          }
          className="relative h-[198px] w-[318px] cursor-pointer rounded-work sm:h-[220px] sm:w-[352px]"
        >
          <motion.div
            animate={{ rotateY: flipped ? 180 : 0 }}
            transition={reduce ? { duration: 0 } : cardFlip}
            style={{ transformStyle: "preserve-3d" }}
            className="relative size-full"
          >
            <CardFront glare={glare} hovering={hovering} />
            <CardBack />
          </motion.div>
        </motion.div>
      </motion.div>
      <button
        type="button"
        onClick={() => setFlipped((value) => !value)}
        className="text-[14px] text-ink underline decoration-1 underline-offset-4 transition-opacity duration-[120ms] hover:opacity-80"
      >
        {flipped ? "앞면 보기" : "뒷면 보기"}
      </button>
    </div>
  );
}

function CardFront({
  glare,
  hovering,
}: {
  glare: MotionValue<string>;
  hovering: boolean;
}) {
  return (
    <div
      className="card-face absolute inset-0 flex flex-col justify-between rounded-work bg-[#fbfbfa] p-6 text-[#1d1b19] shadow-[0_30px_60px_-20px_rgba(0,0,0,0.65),0_2px_0_#d9d5cf]"
      style={{ transformStyle: "preserve-3d" }}
    >
      <div style={{ transform: "translateZ(36px)" }}>
        <p className="font-title text-[30px] leading-none font-bold">
          {person.name}
        </p>
        <p className="mt-3 text-[14px] text-[#6f6a64]">
          {card.role}, {card.company}
        </p>
      </div>
      <div
        className="flex items-end justify-between"
        style={{ transform: "translateZ(22px)" }}
      >
        <p className="text-[13px] text-[#6f6a64]">{card.place}</p>
        <span
          className="grid size-11 place-items-center rounded-full border-2 border-[#8a4b22] font-title text-[18px] font-bold text-[#8a4b22]"
          style={{ transform: "translateZ(18px) rotate(-8deg)" }}
        >
          {card.seal}
        </span>
      </div>
      <motion.div
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-work transition-opacity duration-200"
        style={{ backgroundImage: glare, opacity: hovering ? 1 : 0 }}
      />
    </div>
  );
}

function CardBack() {
  return (
    <div
      className="card-face absolute inset-0 flex flex-col justify-between rounded-work bg-[#8a4b22] p-6 text-[#fbfbfa] shadow-[0_30px_60px_-20px_rgba(0,0,0,0.65)]"
      style={{ transform: "rotateY(180deg)", transformStyle: "preserve-3d" }}
    >
      <p
        className="font-title text-[18px] font-bold"
        style={{ transform: "translateZ(30px)" }}
      >
        연락은 이메일로
      </p>
      <div style={{ transform: "translateZ(24px)" }}>
        <a
          href={`mailto:${email}`}
          onClick={(event) => event.stopPropagation()}
          className="text-[17px] underline decoration-1 underline-offset-4"
        >
          {email}
        </a>
        <p className="mt-2 text-[13px] text-[#f1ddd0]">
          강연과 글 요청을 받습니다
        </p>
      </div>
    </div>
  );
}

// 스크롤로 화면에 들어오는 덩어리. 24px 아래에서 제자리로 오르고, 글자는 처음부터 보인다
function Reveal({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { y: 24 }}
      whileInView={{ y: 0 }}
      viewport={{ once: true, margin: "0px 0px -60px 0px" }}
      transition={reveal}
    >
      {children}
    </motion.div>
  );
}

function SectionTitle({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="font-title text-[28px] leading-snug font-bold">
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
    <section aria-labelledby="bio-title">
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
    <motion.div
      initial={false}
      animate={{ height }}
      transition={heightChange}
      className="relative overflow-hidden"
    >
      <div ref={inner}>{children}</div>
    </motion.div>
  );
}

// r3: 갱신한 날과 있는 곳 한 줄, 짧은 문단
function Now() {
  return (
    <Reveal className="mt-24">
      <section aria-labelledby="now-title">
        <SectionTitle id="now-title">지금 하는 일</SectionTitle>
        <p className="mt-2 text-[14px] text-muted">
          {now.updated}에 고침, {now.place}에서
        </p>
        <div className="mt-5">
          <Paragraphs items={now.paragraphs} />
        </div>
      </section>
    </Reveal>
  );
}

// r1: 세로선 위 점으로 이은 연표. 최신이 위.
// 피드백 뒤: 내리는 만큼 세로선이 강조색으로 그어지고, 선이 닿은 점이 차오른다
function Career() {
  const list = useRef<HTMLOListElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: list,
    offset: ["start 75%", "end 55%"],
  });

  return (
    <section aria-labelledby="career-title" className="mt-24">
      <SectionTitle id="career-title">경력</SectionTitle>
      <p className="mt-2 text-[17px] leading-[1.85]">
        지난 몇 년 동안 한 일입니다.
      </p>
      <ol ref={list} className="relative mt-8 ml-[5px] border-l border-line">
        <motion.span
          aria-hidden
          style={{
            scaleY: reduce ? 1 : scrollYProgress,
            transformOrigin: "top",
          }}
          className="absolute top-0 bottom-0 -left-px w-[2px] bg-accent"
        />
        {career.map((item) => (
          <CareerItem key={item.company} item={item} />
        ))}
      </ol>
    </section>
  );
}

function CareerItem({ item }: { item: (typeof career)[number] }) {
  const row = useRef<HTMLLIElement>(null);
  const reached = useInView(row, { margin: "0px 0px -45% 0px" });
  const reduce = useReducedMotion();
  const lit = reduce || reached;

  return (
    <li ref={row} className="relative pb-10 pl-7 last:pb-0">
      <motion.span
        aria-hidden
        animate={{ scale: lit ? 1 : 0.8 }}
        transition={underlineMove}
        className={`absolute top-[8px] -left-[6.5px] size-[12px] rounded-full border-2 transition-colors duration-200 ${lit ? "border-accent bg-accent" : "border-muted bg-[var(--surface)]"}`}
      />
      <Reveal>
        <h3 className="text-[19px] leading-snug">
          {item.role},{" "}
          <span className="font-title font-bold">{item.company}</span>
        </h3>
        <p className="mt-1 text-[14px] text-muted">{item.period}</p>
        <p className="mt-2 text-[15px] leading-[1.75]">{item.text}</p>
      </Reveal>
    </li>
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
    <section aria-labelledby="contact-title" className="band-dark">
      <div className="mx-auto w-full max-w-[640px] px-5 pt-24 pb-28">
        <SectionTitle id="contact-title">연락</SectionTitle>
        <a
          href={`mailto:${email}`}
          className="group relative mt-6 inline-block font-title text-[30px] leading-tight font-bold sm:text-[44px]"
        >
          {email}
          <span
            aria-hidden
            className="absolute inset-x-0 -bottom-1 h-[2px] origin-left scale-x-0 bg-accent transition-transform duration-300 group-hover:scale-x-100"
          />
        </a>
        <div className="mt-10 border-t border-line text-[15px]">
          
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
                  <span className="block pb-3">
                    첫 편지는 12월에 {subscribedTo} 주소로 보냅니다.
                  </span>
                </motion.p>
              )}
            </AnimatePresence>
          </div>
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
function NewsletterForm({
  onCancel,
  onDone,
}: {
  onCancel: () => void;
  onDone: (address: string) => void;
}) {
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
    const timer = window.setTimeout(
      () => setError(!emailPattern.test(address)),
      400,
    );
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
        <div
          id="newsletter-message"
          aria-live="polite"
          className="relative min-h-[1.5em] flex-1"
        >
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
