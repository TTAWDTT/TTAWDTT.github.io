import type { GetStaticPaths, GetStaticProps } from "next";
import type { BlogPostMeta, CommandPostItem } from "@/lib/blog";
import type { BlogCategorySummary } from "@/lib/blog-categories";

import { useEffect } from "react";
import NextHead from "next/head";
import { useRouter } from "next/router";

import { BlogIndexView } from "@/components/blog-index-view";
import { getBlogPosts, getCommandPosts } from "@/lib/blog";
import {
  getBlogCategory,
  getBlogCategoryPaths,
  legacyCategoryRedirects,
} from "@/lib/blog-categories";

type CategoryPageProps = {
  category: BlogCategorySummary | null;
  posts: BlogPostMeta[];
  commandPosts: CommandPostItem[];
  title: string;
  redirectTo?: string;
};

export default function CategoryPage({
  category,
  posts,
  redirectTo,
}: CategoryPageProps) {
  const router = useRouter();

  useEffect(() => {
    if (redirectTo) {
      router.replace(redirectTo);
    }
  }, [redirectTo, router]);

  return (
    <>
      {redirectTo ? (
        <NextHead>
          <meta content={`0;url=${redirectTo}`} httpEquiv="refresh" />
        </NextHead>
      ) : null}
      <BlogIndexView activeCategory={category?.key} posts={posts} />
    </>
  );
}

export const getStaticPaths: GetStaticPaths = async () => {
  return {
    paths: getBlogCategoryPaths().map((category) => ({
      params: { category },
    })),
    fallback: false,
  };
};

export const getStaticProps: GetStaticProps<CategoryPageProps> = async ({
  params,
}) => {
  const rawKey = String(params?.category);
  const posts = getBlogPosts();
  const commandPosts = getCommandPosts(posts);
  const legacyRedirect = legacyCategoryRedirects[rawKey];

  if (legacyRedirect) {
    const target = legacyRedirect.targetCategory
      ? getBlogCategory(legacyRedirect.targetCategory)
      : null;

    return {
      props: {
        category: target ? { key: target.key, label: target.label } : null,
        posts,
        commandPosts,
        title: target ? `${target.label} · Blogs` : "Blogs",
        redirectTo: legacyRedirect.href,
      },
    };
  }

  const category = getBlogCategory(rawKey);

  if (!category) {
    return {
      notFound: true,
    };
  }

  return {
    props: {
      category: { key: category.key, label: category.label },
      posts,
      commandPosts,
      title: `${category.label} · Blogs`,
    },
  };
};
