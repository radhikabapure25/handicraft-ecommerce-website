import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  Clock,
  Mail,
  Search,
  Sparkles,
  Tag,
} from 'lucide-react';
import { BLOG_CATEGORIES, BLOG_POSTS, type BlogCategory, type BlogPost } from '../domain/blogs';
import { apiFetch } from '../lib/supabaseApi';

interface BlogPageProps {
  onOpenProductBySlug: (slug: string) => void;
  onOpenOffers: () => void;
}

export function BlogPage({ onOpenProductBySlug, onOpenOffers }: BlogPageProps) {
  const [selectedCategory, setSelectedCategory] = useState<'All' | BlogCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [activePost, setActivePost] = useState<BlogPost | null>(null);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterStatus, setNewsletterStatus] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = { All: BLOG_POSTS.length };
    for (const post of BLOG_POSTS) {
      map[post.category] = (map[post.category] || 0) + 1;
    }
    return map;
  }, []);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return BLOG_POSTS.filter((post) => {
      if (selectedCategory !== 'All' && post.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        post.title.toLowerCase().includes(q) ||
        post.excerpt.toLowerCase().includes(q) ||
        post.authorStudio.toLowerCase().includes(q) ||
        post.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [selectedCategory, searchQuery]);

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    setNewsletterStatus(null);
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/notifications/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: newsletterEmail.trim(),
          notifyNewProducts: true,
          notifySaturdayOffers: true,
          notifyBlogStories: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNewsletterStatus(data.error || 'Please enter a valid email address.');
        return;
      }
      setNewsletterEmail('');
      setNewsletterStatus(
        `Subscribed ${data.subscription.email} — you will receive new product drops, Saturday 15% offers, and studio stories.`
      );
    } catch {
      setNewsletterStatus('Could not save your email right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (activePost) {
    return (
      <article className="bg-[#FBF9FD] dark:bg-[#100D18] min-h-[calc(100vh-116px)] transition-colors duration-300">
        <div className="max-w-4xl mx-auto px-6 py-10 space-y-8">
          <button
            type="button"
            onClick={() => setActivePost(null)}
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#5E43A6] dark:text-[#C4AEFA] hover:underline cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to All {BLOG_POSTS.length} Blog Posts
          </button>

          <header className="space-y-4">
            <div className="flex flex-wrap items-center gap-3 text-xs text-[#5A5268] dark:text-[#BFB5D4]">
              <span className="font-semibold text-[#5E43A6] dark:text-[#C4AEFA]">
                {activePost.category}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" />
                {activePost.publishedDate}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                {activePost.readTimeMin} min read
              </span>
            </div>

            <h1 className="font-display text-3xl sm:text-5xl font-semibold text-[#211B2E] dark:text-[#F6F2FD] leading-[1.12] text-balance">
              {activePost.title}
            </h1>

            <p className="text-base text-[#5A5268] dark:text-[#C7BDD9] leading-relaxed">
              {activePost.excerpt}
            </p>

            <div className="pt-2 border-t border-[#E5DEF0] dark:border-[#2E2642] flex flex-wrap items-center justify-between gap-3 text-xs text-[#5A5268] dark:text-[#BFB5D4]">
              <span>
                Written by{' '}
                <strong className="text-[#211B2E] dark:text-[#F6F2FD]">{activePost.author}</strong>{' '}
                — {activePost.authorStudio}
              </span>
              <div className="flex flex-wrap gap-2">
                {activePost.tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#F3EFFA] dark:bg-[#241D35] text-[#5E43A6] dark:text-[#C4AEFA] font-medium"
                  >
                    <Tag className="w-3 h-3" />
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          </header>

          <div className="rounded-2xl overflow-hidden border border-[#E5DEF0] dark:border-[#2E2642] bg-white dark:bg-[#1A1527]">
            <img
              src={activePost.coverImage}
              alt={activePost.coverAlt}
              referrerPolicy="no-referrer"
              className="w-full aspect-[16/9] object-cover"
            />
          </div>

          <div className="bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-2xl p-6 sm:p-10 space-y-8">
            {activePost.sections.map((section) => (
              <section key={section.heading} className="space-y-2.5">
                <h2 className="font-display text-2xl font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                  {section.heading}
                </h2>
                <p className="text-base text-[#3D354C] dark:text-[#D9D1EA] leading-relaxed">
                  {section.body}
                </p>
              </section>
            ))}

            {/* Related Gift CTA */}
            <div className="mt-8 pt-6 border-t border-[#E5DEF0] dark:border-[#2E2642] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-[#5E43A6] dark:text-[#B89FF6]">
                  Featured in this story
                </p>
                <p className="font-display text-xl font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                  {activePost.relatedProductLabel}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onOpenProductBySlug(activePost.relatedProductSlug)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] cursor-pointer"
                >
                  Shop This Handmade Gift
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onOpenOffers}
                  className="px-4 py-2.5 text-xs font-semibold border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg hover:bg-[#F3EFFA] dark:hover:bg-[#241D35] cursor-pointer"
                >
                  See Saturday 15% Deal
                </button>
              </div>
            </div>
          </div>
        </div>
      </article>
    );
  }

  const featuredPost = BLOG_POSTS[0];
  const isDefaultAllView = selectedCategory === 'All' && searchQuery.trim() === '';
  const gridPosts = isDefaultAllView
    ? filteredPosts.filter((p) => p.id !== featuredPost.id)
    : filteredPosts;

  return (
    <div id="blog-page" className="bg-[#FBF9FD] dark:bg-[#100D18] min-h-[calc(100vh-116px)] transition-colors duration-300">
      <div className="max-w-7xl mx-auto px-6 py-12 space-y-12">
        {/* Editorial Blog Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-semibold text-[#5E43A6] dark:text-[#B89FF6] inline-flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5" />
              Handicraft Journal · {BLOG_POSTS.length} Stories Published
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#211B2E] dark:text-[#F6F2FD] leading-[1.1]">
              Artisan stories, gift ideas &amp; handmade care guides.
            </h1>
            <p className="text-sm sm:text-base text-[#5A5268] dark:text-[#C7BDD9]">
              Practical notes from our partner workshops in Jaipur, Kochi, Bengaluru, Udaipur, and
              Pune on choosing, personalizing, and caring for handmade keepsakes.
            </p>
          </div>

          <div className="relative w-full lg:w-80">
            <Search className="w-4 h-4 text-[#8E859E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Search blog articles"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search stories, Jaipur, crochet, care..."
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-white dark:bg-[#1A1527] text-[#211B2E] dark:text-[#F6F2FD] border border-[#E5DEF0] dark:border-[#32294A] rounded-xl focus:outline-none focus:border-[#5E43A6]"
            />
          </div>
        </div>

        {/* Featured Story Banner (shown only on default All view — excluded from grid below to prevent duplication) */}
        {isDefaultAllView && (
          <section className="bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <img
                src={featuredPost.coverImage}
                alt={featuredPost.coverAlt}
                referrerPolicy="no-referrer"
                className="w-full h-full min-h-[260px] max-h-[400px] object-cover"
              />
            </div>
            <div className="lg:col-span-6 p-7 sm:p-10 flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#5E43A6] dark:text-[#C4AEFA] font-semibold">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Featured Story · {featuredPost.category}</span>
                  <span className="text-[#8E859E]">·</span>
                  <span className="text-[#5A5268] dark:text-[#BFB5D4] font-normal">
                    {featuredPost.publishedDate} · {featuredPost.readTimeMin} min read
                  </span>
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#211B2E] dark:text-[#F6F2FD] leading-tight">
                  {featuredPost.title}
                </h2>
                <p className="text-sm text-[#5A5268] dark:text-[#C7BDD9] leading-relaxed">
                  {featuredPost.excerpt}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#E5DEF0] dark:border-[#2E2642]">
                <span className="text-xs text-[#5A5268] dark:text-[#BFB5D4]">
                  By <strong className="text-[#211B2E] dark:text-white">{featuredPost.author}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setActivePost(featuredPost)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] cursor-pointer"
                >
                  Read Full Article
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Category Filter Bar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#E5DEF0] dark:border-[#2E2642] pb-3">
          {BLOG_CATEGORIES.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#5E43A6] text-white'
                    : 'text-[#5A5268] dark:text-[#C7BDD9] hover:bg-[#F3EFFA] dark:hover:bg-[#241D35]'
                }`}
              >
                {cat === 'All' ? 'All Posts' : cat}{' '}
                <span className="opacity-80">({categoryCounts[cat] ?? 0})</span>
              </button>
            );
          })}
        </div>

        {/* Remaining Unique Blog Cards Grid (3x3 in All view = 10 total unique stories) */}
        {gridPosts.length === 0 ? (
          <div className="bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-2xl p-10 text-center space-y-2">
            <p className="font-display text-xl text-[#211B2E] dark:text-[#F6F2FD]">
              No blog posts match &ldquo;{searchQuery}&rdquo;
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('All');
              }}
              className="text-xs font-semibold text-[#5E43A6] dark:text-[#C4AEFA] underline cursor-pointer"
            >
              Show all {BLOG_POSTS.length} articles
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" data-testid="blog-posts-grid">
            {gridPosts.map((post) => (
              <article
                key={post.id}
                className="bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-2xl overflow-hidden flex flex-col hover:border-[#5E43A6]/50 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => setActivePost(post)}
                  aria-label={`Read article: ${post.title}`}
                  className="block w-full aspect-[16/10] overflow-hidden bg-[#F3EFFA] dark:bg-[#241D35] cursor-pointer"
                >
                  <img
                    src={post.coverImage}
                    alt={post.coverAlt}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-300"
                  />
                </button>
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#5A5268] dark:text-[#BFB5D4]">
                      <span className="font-semibold text-[#5E43A6] dark:text-[#C4AEFA]">
                        {post.category}
                      </span>
                      <span>{post.readTimeMin} min read</span>
                    </div>
                    <h3 className="font-display text-lg font-semibold text-[#211B2E] dark:text-[#F6F2FD] leading-snug">
                      <button
                        type="button"
                        onClick={() => setActivePost(post)}
                        className="text-left hover:text-[#5E43A6] dark:hover:text-[#C4AEFA] cursor-pointer"
                      >
                        {post.title}
                      </button>
                    </h3>
                    <p className="text-xs text-[#5A5268] dark:text-[#C7BDD9] leading-relaxed line-clamp-3">
                      {post.excerpt}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[#E5DEF0] dark:border-[#2E2642] flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#5A5268] dark:text-[#BFB5D4] truncate">
                      {post.publishedDate} · {post.author}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActivePost(post)}
                      className="font-semibold text-[#5E43A6] dark:text-[#C4AEFA] inline-flex items-center gap-1 shrink-0 hover:underline cursor-pointer"
                    >
                      Read
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

        {/* Email Alerts Signup Box inside Blog */}
        <section className="bg-[#F3EFFA] dark:bg-[#1A1527] border border-[#D4C7EB] dark:border-[#32294A] rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-1.5 max-w-xl">
            <p className="text-xs font-semibold text-[#5E43A6] dark:text-[#C4AEFA] inline-flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5" />
              New Product &amp; Saturday Deal Emails
            </p>
            <h2 className="font-display text-2xl font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
              Get notified when new handmade pieces drop or Saturday 15% OFF goes live.
            </h2>
            <p className="text-xs sm:text-sm text-[#5A5268] dark:text-[#C7BDD9]">
              One calm weekly email with fresh artisan arrivals, Saturday auto-discounts, and craft
              stories. Unsubscribe anytime.
            </p>
          </div>
          <form onSubmit={handleSubscribe} className="w-full lg:w-auto flex flex-col gap-2">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="email"
                required
                aria-label="Email address for new product alerts"
                value={newsletterEmail}
                onChange={(e) => setNewsletterEmail(e.target.value)}
                placeholder="you@example.com"
                className="px-4 py-2.5 text-sm bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] border border-[#D4C7EB] dark:border-[#3A3054] rounded-lg sm:w-64 focus:outline-none focus:border-[#5E43A6]"
              />
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 text-xs font-semibold bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                {submitting ? 'Subscribing…' : 'Notify Me'}
              </button>
            </div>
            {newsletterStatus && (
              <p className="text-xs text-[#5E43A6] dark:text-[#C4AEFA] font-medium">
                {newsletterStatus}
              </p>
            )}
          </form>
        </section>
      </div>
    </div>
  );
}
