import type { GetStaticProps } from "next";
import type { BlogHeading, CommandPostItem } from "@/lib/blog";

import { ReadingRail } from "@/components/reading-rail";
import { siteConfig } from "@/config/site";
import { getCommandPosts } from "@/lib/blog";

type AboutPageProps = {
  commandPosts: CommandPostItem[];
  title: string;
};

const aboutToc: BlogHeading[] = [
  { id: "intro", level: 2, text: "关于我" },
  { id: "contact", level: 2, text: "联系" },
];

export default function AboutPage() {
  return (
    <div className="article-wrap">
      <article className="prose-shell slide-enter-content">
        <header className="about-head">
          <img
            alt={siteConfig.name}
            className="home-id__avatar"
            src="/logo.png"
          />
          <div>
            <h1 className="page-h1">自述</h1>
            <p className="page-sub">
              {siteConfig.author} · Tongji University · ByteDance, Shanghai
            </p>
          </div>
        </header>

        <div className="blog-content">
          <h2 id="intro">关于我</h2>
          <p>
            你好，我是 Zhen Luo（罗臻）。目前在同济大学国豪书院读大三，在
            ByteDance（字节跳动）实习。
          </p>
          <p>
            我是一个很发散的人，做过前端开发、生成式推荐系统、扩散模型，目前集中于气象学、Agent
            以及可解释性 AI 相关的研究。做气象学是因为“对全人类有益”，做 Agent
            是因为有钱，做可解释性 AI 纯粹出于好奇。
          </p>
          <p>
            气象学上我主要研究
            CNOP（条件非线性最优扰动）、数据降尺度、数据同化。不过气象学终究是个冷门领域，就算在此处细讲也应该没啥人能理解。但气象领域的各种难题以及方法论可以拿来写出很有意思的
            blog，同时我的导师最近也致力于写公众号，因此我大概也会写很多这方面的文章。
          </p>
          <p>
            Agent 的话，最近集中于做评测，不过周围人都在研究 agent
            线上效果优化的一些细节，例如 PTC mode、router
            等等，所以我也略有耳闻，但这个方面有比我更加精通的同龄人，并且大部分内容属于公司内部机密，所以大概不太会写。另外就是会做做
            RSI，不过，目前我对于这个方向持悲观态度。另外有几个暴论可以说一说：codex
            是最强且最省钱的 harness；目前的 benchmark 全部有问题；GPT 6.2 Sol
            以及 6.2 Astra 并没有落后于同期的 Claude 和 Gemini；RSI
            是伪命题，且存在明确的上限。
          </p>
          <p>
            可解释性 AI 方面比较依赖直觉和灵感吧。CNOP 算是可解释性 AI
            的一个很好的例子，不过目前该学说只建立在气象领域上。考虑到当前的新时代科研工具（LLM）具有一个显著的特点，即“能够很好地融合不同领域的知识”，所以可解释性
            AI 应该朝着跨领域去发展。我的想法是，先在气象学上做出一些可解释性 AI
            的成果，然后再去尝试将其迁移到其他领域，例如生物学、金融、物理等。
          </p>
          <p>
            好了，莫名又写了很多研究相关的内容了……除去这些之外，我大抵算是一个资深的漫画读者，这源于高中时期语文课的无聊，以及，校门口开了间有出售漫画的书店。高中时读了《五等分的花嫁》《电锯人》《炎拳》《文豪野犬》《再见绘梨》……嗯还有很多。当时很喜欢蕾塞，上大学之后就喜欢《无职转生》里头的洛琪希了（虽然不是漫画角色），最近又喜欢同样在《无职转生》中的爱丽丝了。另外，我还是个男子
            200 米国家二级运动员，嗯。
          </p>
          <p>
            另外，我的 mbti 是 ENTP，星座是天蝎。我很想找一个“能接我下班”的女生相处。好吧，“能接我下班”似乎只是一种象征性的描述，准确而言是想找一个有陪伴感的伴侣。
          </p>
          <p>好了，以上就是我的自述了。</p>
          <p>--- 2026.12.15 更新 ---</p>
          <p>我已经遇到了喜欢的女生，她现在是我的女朋友。</p>
          <p>没想到这一天来得如此之快。我为未来的幸福的日子感到激动。</p>
          


          <h2 id="contact">联系</h2>
          <ul>
            <li>
              GitHub：
              <a
                href={siteConfig.links.github}
                rel="noopener noreferrer"
                target="_blank"
              >
                {siteConfig.name} on GitHub
              </a>
            </li>
            <li>
              Email：
              <a href={siteConfig.links.email}>
                {siteConfig.links.email.replace("mailto:", "")}
              </a>
            </li>
            <li>
              <p>微信号：TTAWDTT</p>
            </li>
          </ul>
        </div>
      </article>
      <ReadingRail toc={aboutToc} />
    </div>
  );
}

export const getStaticProps: GetStaticProps<AboutPageProps> = async () => ({
  props: {
    commandPosts: getCommandPosts(),
    title: "About",
  },
});
