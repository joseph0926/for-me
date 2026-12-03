import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";

import {
  kindLabel,
  newsletters,
  stageOf,
  subscriberCount,
  type NewsletterId,
  type Post,
} from "./data";
import { ago } from "./format";
import { Heart, LinkIcon, StageMark } from "./icons";
import { iconSwap, roll, small, toast as toastMotion } from "./motion";
import { href } from "./router";
import {
  cancelSubscription,
  likeCount,
  saveSubscription,
  showToast,
  toggleLike,
  useStore,
} from "./store";

// 고친 정도: 표시와 이름을 함께 둔다. 색만으로 구분하지 않는다.
export function StageLabel({ post }: { post: Post }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <StageMark stage={post.stage} className="shrink-0 text-accent" />
      <span>{stageOf(post.stage).label}</span>
    </span>
  );
}

// r1의 '종류 · 언제' 한 줄
export function MetaLine({
  post,
  showStage = true,
  stageName = false,
}: {
  post: Post;
  showStage?: boolean;
  stageName?: boolean;
}) {
  const kind = post.series
    ? `${post.series.name} ${post.series.no}화`
    : kindLabel(post.kind);
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-[14px] text-faint">
      <span>{kind}</span>
      {showStage && (
        <>
          <span aria-hidden>·</span>
          <StageLabel post={post} />
        </>
      )}
      {stageName && (
        <>
          <span aria-hidden>·</span>
          <span>{stageOf(post.stage).label}</span>
        </>
      )}
      <span aria-hidden>·</span>
      <span>{ago(post.revised)} 고침</span>
    </p>
  );
}

export function PostLink({
  post,
  children,
  className,
}: {
  post: Post;
  children: ReactNode;
  className?: string;
}) {
  return (
    <a href={href({ name: "post", id: post.id })} className={className}>
      {children}
    </a>
  );
}

export function PrimaryButton(
  props: React.ButtonHTMLAttributes<HTMLButtonElement>,
) {
  const { className = "", ...rest } = props;
  return (
    <button
      {...rest}
      className={`press inline-flex h-11 items-center justify-center gap-2 rounded-work bg-accent px-5 text-[15px] font-semibold text-on-accent hover:opacity-90 disabled:opacity-50 ${className}`}
    />
  );
}

// 좋아요 수는 세로로 넘어간다(r4 위 줄의 좋아요 수)
export function LikeCount({ id }: { id: string }) {
  const { liked } = useStore();
  const n = likeCount(id, liked);
  return (
    <span className="num relative inline-block h-[1.4em] min-w-[2.2ch] overflow-hidden text-left align-middle">
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={n}
          className="block"
          initial={{ y: liked.has(id) ? 10 : -10, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: liked.has(id) ? -10 : 10, opacity: 0 }}
          transition={roll}
        >
          {n}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

// 빈 하트와 찬 하트가 같은 칸에서 0.5배로 겹쳐 바뀐다
function HeartSwap({ on }: { on: boolean }) {
  return (
    <span className="relative inline-grid h-[18px] w-[18px] place-items-center">
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={on ? "on" : "off"}
          className="grid"
          initial={{ scale: 0.5, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.5, opacity: 0 }}
          transition={iconSwap}
        >
          <Heart filled={on} />
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

// 좋아요는 위 줄 오른쪽 한 곳에만 둔다(r4). 위 줄이 따라오므로 글 끝에서도 누를 수 있다.
export function LikeButton({ id }: { id: string }) {
  const { liked } = useStore();
  const on = liked.has(id);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? "좋아요 취소" : "좋아요"}
      onClick={() => toggleLike(id)}
      className={`press inline-flex h-10 items-center gap-1 rounded-work px-2 text-[14px] ${on ? "text-accent" : "text-muted hover:text-ink"}`}
    >
      <HeartSwap on={on} />
      <LikeCount id={id} />
    </button>
  );
}

export async function copyLink() {
  const url = window.location.href;
  try {
    await navigator.clipboard.writeText(url);
    showToast("링크를 복사했어요");
  } catch {
    // 클립보드 권한이 없으면 숨은 입력란을 골라 한 번 더 시도한다
    const input = document.createElement("textarea");
    input.value = url;
    input.setAttribute("readonly", "");
    input.style.position = "fixed";
    input.style.opacity = "0";
    document.body.appendChild(input);
    input.select();
    const ok = document.execCommand("copy");
    input.remove();
    showToast(
      ok
        ? "링크를 복사했어요"
        : "링크를 복사하지 못했어요. 주소창에서 복사해 주세요",
    );
  }
}

export function ShareButton() {
  return (
    <button
      type="button"
      aria-label="링크 복사"
      onClick={copyLink}
      className="press inline-flex h-10 w-10 items-center justify-center rounded-work text-muted hover:text-ink"
    >
      <LinkIcon />
    </button>
  );
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// 오류 문구는 칸 바로 아래 자리에서 160ms로 진해지고 같은 길로 사라진다
function FieldError({
  id,
  text,
  center,
}: {
  id: string;
  text: string | null;
  center?: boolean;
}) {
  return (
    <AnimatePresence initial={false}>
      {text && (
        <motion.p
          id={id}
          role="alert"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
          className={`overflow-hidden text-[14px] text-struck ${center ? "text-center" : "text-left"}`}
        >
          <span className="block pt-1.5">{text}</span>
        </motion.p>
      )}
    </AnimatePresence>
  );
}

// r3의 구독: 소식지 두 개를 한 줄씩, 이메일 칸 아래 소식지마다 체크 상자, 구독 버튼, 구독자 수와 해지 안내
export function Subscribe({ id }: { id: string }) {
  const { subscribed } = useStore();
  const [email, setEmail] = useState("");
  const [lists, setLists] = useState<NewsletterId[]>(
    newsletters.map((n) => n.id),
  );
  const [emailError, setEmailError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  // 입력을 400ms 멈추면 검사한다. 빈 칸은 구독을 누를 때만 알린다.
  useEffect(() => {
    const v = email.trim();
    if (!v) return;
    const t = window.setTimeout(
      () =>
        setEmailError(
          emailPattern.test(v) ? null : "이메일 주소를 확인해 주세요.",
        ),
      400,
    );
    return () => window.clearTimeout(t);
  }, [email]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const okEmail = emailPattern.test(email.trim());
    setEmailError(okEmail ? null : "이메일 주소를 확인해 주세요.");
    setListError(lists.length ? null : "받을 소식지를 하나 이상 골라 주세요.");
    if (!okEmail || !lists.length) return;
    // 결과는 누른 자리의 '구독했어요'가 보여 주므로 알림을 따로 띄우지 않는다
    saveSubscription(email.trim(), lists);
  };

  const toggle = (n: NewsletterId) => {
    setLists((cur) =>
      cur.includes(n) ? cur.filter((x) => x !== n) : [...cur, n],
    );
    setListError(null);
  };

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="mx-auto max-w-[520px] text-center"
    >
      <h2
        id={`${id}-title`}
        className="text-[24px] font-semibold tracking-[-0.01em]"
      >
        소식지 받기
      </h2>
      <ul className="mt-3 space-y-1 text-[16px]">
        {newsletters.map((n) => (
          <li key={n.id}>
            <span className="underline decoration-1 underline-offset-4">
              {n.name}
            </span>
            <span>: {n.covers} </span>
            <span className="text-faint">({n.cadence})</span>
          </li>
        ))}
      </ul>
      <AnimatePresence mode="wait" initial={false}>
        {subscribed ? (
          <motion.div
            key="done"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={small}
            className="mt-6"
          >
            <p className="text-[18px] font-semibold text-accent">구독했어요</p>
            <p className="mt-1 text-[15px] text-muted">
              {subscribed.email}로{" "}
              {subscribed.lists
                .map((l) => newsletters.find((n) => n.id === l)!.name)
                .join(", ")}
              을 보내 드릴게요.
            </p>
            <button
              type="button"
              onClick={() => cancelSubscription()}
              className="press mt-3 text-[14px] text-muted underline decoration-1 underline-offset-4 hover:text-ink"
            >
              다른 주소로 바꾸기
            </button>
          </motion.div>
        ) : (
          <motion.form
            key="form"
            noValidate
            onSubmit={submit}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={small}
            className="mx-auto mt-6 max-w-[340px]"
          >
            <label
              htmlFor={`${id}-email`}
              className="block text-left text-[13px] font-semibold"
            >
              이메일 주소
            </label>
            <input
              id={`${id}-email`}
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={emailError ? true : undefined}
              aria-describedby={emailError ? `${id}-email-error` : undefined}
              className="field mt-1.5 h-10 w-full rounded-work border border-line bg-surface px-3 text-[16px] aria-invalid:border-struck"
            />
            <FieldError id={`${id}-email-error`} text={emailError} />
            <fieldset
              className="mt-4"
              aria-describedby={listError ? `${id}-list-error` : undefined}
            >
              <legend className="sr-only">받을 소식지</legend>
              <div className="flex flex-col items-center gap-2">
                {newsletters.map((n) => (
                  <label
                    key={n.id}
                    className="inline-flex cursor-pointer items-center gap-2 text-[15px]"
                  >
                    <input
                      type="checkbox"
                      checked={lists.includes(n.id)}
                      onChange={() => toggle(n.id)}
                      className="h-4 w-4 accent-[var(--accent)]"
                    />
                    <span className="font-semibold">{n.name}</span>
                    <span className="text-faint">({n.cadence})</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <FieldError id={`${id}-list-error`} text={listError} center />
            <PrimaryButton type="submit" className="mt-4 min-w-[120px]">
              구독
            </PrimaryButton>
            <p className="num mt-3 text-[13px] text-faint">
              {subscriberCount.toLocaleString("ko-KR")}명이 받고 있어요. 언제든
              한 번에 그만 받을 수 있어요.
            </p>
          </motion.form>
        )}
      </AnimatePresence>
    </section>
  );
}

export function Toast() {
  const { toast } = useStore();
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4 sm:inset-x-auto sm:right-6 sm:justify-end sm:px-0"
    >
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={toastMotion}
            className="rounded-work bg-ink px-4 py-2.5 text-[14px] text-surface shadow-[var(--shadow)]"
          >
            {toast.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
