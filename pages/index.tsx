import type { GetStaticProps } from "next";
import type { BlogPostMeta, CommandPostItem } from "@/lib/blog";

import { useEffect, useState, type CSSProperties } from "react";

import { GithubIcon, MailIcon, WindIcon } from "@/components/icons";
import { TransitionLink } from "@/components/transition-link";
import { siteConfig } from "@/config/site";
import { getBlogPosts, getCommandPosts } from "@/lib/blog";
import {
  getTransitionPostSlug,
  subscribeTransitionSlug,
} from "@/lib/view-transition";

type IndexPageProps = {
  recentPosts: BlogPostMeta[];
  commandPosts: CommandPostItem[];
};

const journeyItems = [
  {
    period: "实习",
    title: " ByteDance（字节跳动）",
    detail: "上海 · 抖音 AI · Agent",
  },
  {
    period: "本科在读",
    title: "同济大学",
    detail: "国豪书院 · 软件工程（精英班）",
  },
] as const;

export default function IndexPage({ recentPosts }: IndexPageProps) {
  const [transitionSlug, setTransitionSlug] = useState<string | null>(() =>
    getTransitionPostSlug(),
  );

  useEffect(
    () =>
      subscribeTransitionSlug(() => {
        setTransitionSlug(getTransitionPostSlug());
      }),
    [],
  );

  return (
    <article className="prose-shell home-narrative slide-enter-content">
      <header className="home-id">
        <img
          alt={siteConfig.name}
          className="home-id__avatar"
          src="/logo.png"
        />
        <div>
          <h1 className="home-id__title">{siteConfig.name}</h1>
          <p className="home-id__sub">
            Tongji University · ByteDance, Shanghai
          </p>
        </div>
      </header>

      <p className="home-copy">Hello World</p>

      <section className="home-block">
        <div className="block-head">
          <h2>近期笔墨</h2>
          <TransitionLink
            className="block-more"
            direction="forward"
            href="/blog"
          >
            全部文章 →
          </TransitionLink>
        </div>
        <ul className="antfu-post-list">
          {recentPosts.map((post) => (
            <li key={post.slug} className="antfu-post-row">
              <TransitionLink
                className="antfu-post-row__link"
                direction="forward"
                href={`/blog/${post.slug}`}
                transitionSlug={post.slug}
              >
                <span
                  className="antfu-post-row__title"
                  style={
                    transitionSlug === post.slug
                      ? ({
                          viewTransitionName: "post-title",
                        } as CSSProperties)
                      : undefined
                  }
                >
                  {post.title}
                </span>
                <span className="antfu-post-row__meta">
                  <time dateTime={post.dateIso}>{post.dateDisplay}</time>
                  <span aria-hidden="true">·</span>
                  <span className="antfu-post-row__cat">
                    {post.category.label}
                  </span>
                </span>
              </TransitionLink>
            </li>
          ))}
        </ul>
      </section>

      <section className="home-block">
        <div className="block-head">
          <h2>研究脉络</h2>
          <TransitionLink
            className="block-more"
            direction="forward"
            href="/about"
          >
            更多自述 →
          </TransitionLink>
        </div>
        <div className="journey-list">
          {journeyItems.map((item) => (
            <div key={item.title} className="journey-row">
              <span className="journey-row__period">{item.period}</span>
              <div>
                <p className="journey-row__title">{item.title}</p>
                <p className="journey-row__detail">{item.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="home-block">
        <p className="home-quote">「 {siteConfig.quote} 」</p>
        <div className="social-pills">
          <a
            className="social-pill"
            href={siteConfig.links.github}
            rel="noopener noreferrer"
            target="_blank"
          >
            <GithubIcon size={15} />
            <span>GitHub</span>
          </a>
          <a className="social-pill" href={siteConfig.links.email}>
            <MailIcon size={15} />
            <span>Email</span>
          </a>
          <a
            className="social-pill"
            href={siteConfig.links.cnop}
            rel="noopener noreferrer"
            target="_blank"
          >
            <WindIcon size={15} />
            <span>CNOP</span>
          </a>
        </div>
      </section>
    </article>
  );
}

export const getStaticProps: GetStaticProps<IndexPageProps> = async () => {
  const posts = getBlogPosts();

  return {
    props: {
      recentPosts: posts.slice(0, 6),
      commandPosts: getCommandPosts(posts),
    },
  };
};
