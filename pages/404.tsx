import { TransitionLink } from "@/components/transition-link";

export default function NotFoundPage() {
  return (
    <section className="prose-shell not-found slide-enter-content">
      <h1>404</h1>
      <p>页面不存在。</p>
      <div className="cd-back">
        <TransitionLink direction="back" href="/">
          &gt; cd ..
        </TransitionLink>
      </div>
    </section>
  );
}
