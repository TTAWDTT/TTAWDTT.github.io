import type { GetStaticProps } from "next";
import type { BlogPostMeta, CommandPostItem } from "@/lib/blog";

import { BlogIndexView } from "@/components/blog-index-view";
import { getBlogPosts, getCommandPosts } from "@/lib/blog";

type BlogPageProps = {
  posts: BlogPostMeta[];
  commandPosts: CommandPostItem[];
  title: string;
};

export default function BlogPage({ posts }: BlogPageProps) {
  return <BlogIndexView posts={posts} />;
}

export const getStaticProps: GetStaticProps<BlogPageProps> = async () => {
  const posts = getBlogPosts();

  return {
    props: {
      posts,
      commandPosts: getCommandPosts(posts),
      title: "Blogs",
    },
  };
};
