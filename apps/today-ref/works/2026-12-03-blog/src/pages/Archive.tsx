import { posts, writer } from "../data";
import { monthLabel } from "../format";
import { href } from "../router";
import { PostLink } from "../ui";

// r3 전체 글: 월 머리말 아래 제목과 한 줄 설명만 쌓은 한 단 목록. 그림과 카드는 쓰지 않는다.
export function Archive() {
  const sorted = [...posts].sort((a, b) => b.written.localeCompare(a.written));
  const months: { label: string; items: typeof posts }[] = [];
  for (const p of sorted) {
    const label = monthLabel(p.written);
    const last = months[months.length - 1];
    if (last?.label === label) last.items.push(p);
    else months.push({ label, items: [p] });
  }

  return (
    <div className="mx-auto max-w-[1280px] px-5 pt-10 pb-24 sm:px-8 sm:pt-16">
      <div className="mx-auto max-w-[680px]">
        <h1 className="text-[30px] leading-tight tracking-[-0.02em] sm:text-[34px]">
          <a
            href={href({ name: "home" })}
            className="press underline decoration-accent decoration-2 underline-offset-[6px] hover:text-accent"
          >
            {writer.name}
          </a>
          이 쓴 글 전부
        </h1>
        <p className="mt-4 text-[17px] text-muted">
          몇몇 글은 「월간 책방」과 「출판 소식」에 먼저 실렸습니다. 여기 있는
          글은 실린 뒤에 다시 고친 판입니다. 처음 쓴 달 순서로 둡니다.
        </p>

        <h2 className="mt-12 text-[28px] font-semibold tracking-[-0.01em]">
          글
        </h2>
        <div className="mt-6 space-y-10">
          {months.map((m) => (
            <section key={m.label} aria-label={m.label}>
              <h3 className="num text-[13px] font-semibold text-faint">
                {m.label}
              </h3>
              <ul className="mt-2 space-y-5">
                {m.items.map((p) => (
                  <li key={p.id}>
                    <PostLink post={p} className="group block">
                      <span className="block text-[24px] leading-snug tracking-[-0.01em] group-hover:text-accent sm:text-[26px]">
                        {p.title}
                      </span>
                      <span className="mt-1 block text-[16px] text-muted">
                        {p.sub}
                      </span>
                    </PostLink>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
