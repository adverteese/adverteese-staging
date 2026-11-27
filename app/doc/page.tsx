'use client';

import Image from 'next/image';

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from '@/lib/navigation';
import Navigation from '@/components/ui/navigation';
import Footer from '@/components/ui/footer';
import { CustomVideoPlayer } from '@/components/ads/CustomVideoPlayer';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import {
  Sparkles,
  Layers,
  BarChart3,
  ShieldCheck,
  ChevronsUpDown,
  Download,
  PlayCircle,
  AlertTriangle,
  BookOpen,
  Bookmark,
  ThumbsUp,
  ThumbsDown,
  Send,
  Filter,
  FlaskConical,
  ChevronRight,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { AppDocPageLabeledItem as LabeledItem, AppDocPageMediaBlock as MediaBlock, AppDocPageFeatureCardData as FeatureCardData, AppDocPageUsageStep as UsageStep, AppDocPageFeatureDetailCardData as FeatureDetailCardData, AppDocPageTroubleshootingRowData as TroubleshootingRowData, AppDocPageFaqEntry as FaqEntry, AppDocPageDocSection as DocSection, AppDocPageDocNavGroup as DocNavGroup } from '@/types/pages/content-pages';


const DOC_SECTIONS: DocSection[] = [
  { id: 'overview', label: 'Overview / Intro' },
  { id: 'key-features', label: 'Key Features' },
  { id: 'getting-started', label: 'Getting Started' },
  { id: 'usage-guide', label: 'Usage Guide' },
  { id: 'feature-details', label: 'How Features Work' },
  { id: 'troubleshooting', label: 'Troubleshooting' },
  { id: 'faqs', label: 'FAQs' },
];

const DOC_SECTION_LABELS = DOC_SECTIONS.reduce<Record<string, string>>((map, section) => {
  map[section.id] = section.label;
  return map;
}, {});

const DOC_NAV_GROUPS: DocNavGroup[] = [
  {
    title: 'Adverteese Agent Builder overview',
    sections: ['overview', 'key-features'],
  },
  {
    title: 'Agent workspace',
    sections: ['getting-started', 'usage-guide', 'walkthrough'],
  },
  {
    title: 'Ad engine references',
    sections: ['feature-details', 'troubleshooting', 'faqs', 'glossary', 'final-notes'],
  },
];

const DOC_BREADCRUMBS = [
  { label: 'Home', href: '/' },
  { label: 'Documentation', href: '/doc' },
  { label: 'Guides', href: '/doc#overview' },
];

const SECTION_CARD_CLASS = 'rounded-3xl border border-border bg-card p-8 shadow-sm';

const HERO_STATS: LabeledItem[] = [
  {
    label: 'Who this is for',
    value: 'Small business owners and founders running paid ads.',
  },
  {
    label: 'What you need',
    value:
      'An Adverteese account. To publish through your own ad accounts, connect Google, Meta, TikTok or YouTube.',
  },
  {
    label: 'How it works',
    value: 'Save a draft any time, send it for review or publish, then check your results.',
  },
];

const FEATURE_CARDS: FeatureCardData[] = [
  {
    title: 'Ad Campaign Builder',
    description:
      'Create an ad once and choose where it runs: Google, Meta (Facebook and Instagram), TikTok or YouTube.',
    icon: Layers,
    items: [
      { label: 'Help text', value: 'Click Create Ad, then choose your channels.' },
      { label: 'Notes', value: 'You can save an ad as a draft and finish it later.' },
      { label: 'Tips', value: 'Keep one clear goal and one call to action per ad.' },
      { label: 'Warning', value: 'Connect your ad account first, or publishing will fail.' },
      { label: 'Next', value: 'Preview your ad, then send it for review or publish it.' },
    ],
  },
  {
    title: 'AI Creative & Copy Studio',
    description:
      'Generate headlines, descriptions and images for your ad. Your plan sets how many AI credits you get.',
    icon: Sparkles,
    items: [
      { label: 'Help text', value: 'Use Generate with AI when you create an ad.' },
      { label: 'Notes', value: 'Each generation uses AI credits. Unused credits reset when your plan renews.' },
      { label: 'Tips', value: 'Describe your business, your offer and your customer in plain words.' },
      { label: 'Warning', value: 'Always read the result before you publish. You are responsible for your ad.' },
      { label: 'Next', value: 'Edit the result, then use it in your ad.' },
    ],
  },
  {
    title: 'Results & Anabel',
    description:
      'See how your own ads are doing. Premium plans can ask Anabel, our AI assistant, questions about their results.',
    icon: BarChart3,
    items: [
      { label: 'Help text', value: 'Open Analytics to see results for your ads.' },
      { label: 'Notes', value: 'Anabel learns lessons from your own ads only, to help improve the next ones.' },
      { label: 'Tips', value: 'Give each ad time to collect results before you judge it.' },
      { label: 'Warning', value: 'Results from different platforms are measured in different ways.' },
      { label: 'Next', value: 'Use the lessons when you create your next ad.' },
    ],
  },
  {
    title: 'Approvals & Safety Checks',
    description:
      'Ads on the Free plan are reviewed by our team before they go live. Paid plans can publish their own approved ads.',
    icon: ShieldCheck,
    items: [
      { label: 'Notes', value: 'You get a message when an ad is approved or needs changes.' },
      { label: 'Tips', value: 'Clear, honest ads with a real website link are approved faster.' },
      { label: 'Warning', value: 'An ad must be approved before it can be published.' },
      { label: 'Next', value: 'Your ad shows its status, for example Draft, Pending approval or Approved.' },
    ],
  },
];

const USAGE_STEPS: UsageStep[] = [
  {
    step: 1,
    title: 'Start an Ad',
    tag: 'What to click',
    description:
      'From the dashboard, click Create Ad. Add your title, description, website link and call to action.',
    bullets: [
    ],
    media: {
      title: 'Create Ad',
      description: 'The Create Ad page.',
      type: 'image',
      src: '/doc/create1.png',
      alt: 'Adverteese ad creation page',
      items: [
        { label: 'Help text', value: 'Choose the channels where you want your ad to run.' },
        { label: 'Tips', value: 'Start with one or two channels until you see how they perform.' },
      ],
    },
  },
  {
    step: 2,
    title: 'Choose Your Audience',
    tag: 'Audience',
    description:
      'Set where and who your ad is for, such as location and interests. AI can suggest targeting ideas.',
    bullets: [
      { label: 'What happens next', value: 'Your choices are saved with the ad.' },
      { label: 'Expected output', value: 'An audience set for each channel you picked.' },
    ],
  },
  {
    step: 3,
    title: 'Add Your Creative',
    tag: 'Creative',
    description:
      'Upload your own image or video, or generate one with AI, then add your headline and description.',
    bullets: [
      { label: 'What happens next', value: 'You see a preview of your ad.' },
      {
        label: 'Expected output',
        value: 'A headline, description and image or video ready for review.',
      },
    ],
    media: {
      title: 'Generative Creative',
      description: 'Creating video with AI.',
      type: 'video',
      src: '/doc/genvideo1.mp4',
      items: [
        {
          label: 'Help text',
          value: 'Where your plan includes it, use AI to create video as well as images.',
        },
      ],
    },
  },
  {
    step: 4,
    title: 'Set Budget & Dates',
    tag: 'Budget',
    description: 'Choose your budget and how long the ad should run.',
    bullets: [
      {
        label: 'What happens next',
        value: 'Your plan sets the longest run time and how many ads you can have.',
      },
      { label: 'Expected output', value: 'A budget and run dates saved with your ad.' },
    ],
  },
  {
    step: 5,
    title: 'Review & Publish',
    tag: 'Review',
    description:
      'Check everything, then send your ad for approval. Once it is approved, publish it to your selected channels.',
    bullets: [
      { label: 'What happens next', value: 'Checks run before publishing, for example that your ad account is connected.' },
      { label: 'Expected output', value: 'Your ad status moves from Pending approval to Approved, then Published.' },
      {
        label: 'Additional tips',
        value: 'If something fails, the message tells you what to fix.',
      },
    ],
    media: {
      title: 'Review and publish',
      description: 'Preview your final ad before publishing.',
      type: 'video',
      src: '/doc/genvideo2.mp4',
      items: [
        { label: 'Tip', value: 'Check your website link and call to action before you publish.' },
      ],
    },
  },
  {
    step: 6,
    title: 'Check Your Results',
    tag: 'Optimize',
    description: 'See how your ads perform, then use what you learn on your next ad.',
    bullets: [
      {
        label: 'What happens next',
        value: 'Your results appear in Analytics once the ad has run.',
      },
      { label: 'Expected output', value: 'Clear numbers for your own ads.' },
      { label: 'Additional tips', value: 'Premium plans can ask Anabel what the results mean.' },
    ],
  },
];


const FEATURE_DETAILS: FeatureDetailCardData[] = [
  {
    title: 'AI Copy & Creative',
    description:
      'Give a short description of your business and offer. AI writes options for your ad.',
    items: [
      { label: 'Help text', value: 'The more specific your description, the better the result.' },
      { label: 'Tips', value: 'Try more than one version and keep the best.' },
      { label: 'Warning', value: 'Check claims, prices and offers are true before publishing.' },
      { label: 'Next', value: 'Pick an option and edit it as you like.' },
    ],
  },
  {
    title: 'Publishing to Your Ad Accounts',
    description:
      'Adverteese publishes through your own connected Google, Meta, TikTok or YouTube account.',
    items: [
      { label: 'Help text', value: 'Connect each account in Settings before you publish.' },
      { label: 'Notes', value: 'If a connection expires or is removed, we send you a reminder to reconnect it.' },
      { label: 'Warning', value: 'The ad platform may still review your ad and can reject it.' },
      { label: 'Next', value: 'Your ad shows as published once the platform accepts it.' },
    ],
  },
  {
    title: 'Plans & AI Credits',
    description: 'Your plan decides how many ads you can run and how many AI credits you get.',
    items: [
      { label: 'Help text', value: 'Compare Free, Basic, Premium and Enterprise on the Pricing page.' },
      { label: 'Notes', value: 'AI credits reset each time your plan renews. Unused credits do not carry over.' },
      { label: 'Tips', value: 'We send a message when your credits run low or your plan is about to end.' },
      { label: 'Next', value: 'If your plan ends, your account moves to Free. Renew any time to switch paid features back on.' },
    ],
  },
  {
    title: 'Approvals & Records',
    description: 'Ads are checked before they go live, and every status change is recorded.',
    items: [
      { label: 'Help text', value: 'Free plan ads are reviewed by our team.' },
      { label: 'Notes', value: 'Paid plans can approve and publish their own ads.' },
      { label: 'Warning', value: 'An ad that is not approved cannot be published.' },
      { label: 'Next', value: 'You will see the result in your messages and on the ad.' },
    ],
  },
  {
    title: 'Results, Links & Anabel',
    description:
      'Website links in your published ads are tagged so you can tell which ads bring visitors. Anabel uses results from your own ads to suggest improvements.',
    items: [
      { label: 'Help text', value: 'Ask Anabel (Premium) about your results in everyday language.' },
      { label: 'Notes', value: 'Your results are private to your business.' },
      { label: 'Warning', value: 'With few visitors, results can be noisy. Wait for more data.' },
      { label: 'Next', value: 'Choose the lessons you want Anabel to use on your next ad.' },
    ],
  },
  {
    title: 'Enquiries from Your Ad Page',
    description:
      'Each ad has a public page with a contact form, so people can send you an enquiry.',
    items: [
      { label: 'Help text', value: 'Enquiries arrive in your messages.' },
      { label: 'Notes', value: 'You can choose to tell your own Meta tracking when an enquiry happens. This is off by default and needs the visitor to agree first.' },
      { label: 'Warning', value: "We never send the visitor's name, email, phone or message to Meta." },
    ],
  },
];

const TROUBLESHOOTING_ROWS: TroubleshootingRowData[] = [
  {
    issue: 'My ad will not publish',
    action: 'Check that it is approved and that your ad account is connected, then try again.',
    next: 'The message on screen tells you what to fix.',
    severity: 'medium',
  },
  {
    issue: 'My ad is waiting for approval',
    action: 'Free plan ads are reviewed by our team. Check your messages for the result.',
    next: 'You get a message when it is approved or needs changes.',
    severity: 'low',
  },
  {
    issue: 'My ad was rejected',
    action: 'Open the reason, change your ad, and send it again.',
    next: 'The status changes to Pending approval, then Approved.',
    severity: 'low',
  },
  {
    issue: 'An ad account needs reconnecting',
    action: 'Open Settings and connect the account again. Access can expire or be removed.',
    next: 'The account shows as connected and you can publish again.',
    severity: 'high',
  },
  {
    issue: 'I have run out of AI credits',
    action: 'Wait for your plan to renew, or upgrade your plan.',
    next: 'Your credits reset at renewal.',
    severity: 'medium',
  },
  {
    issue: 'My plan has ended',
    action: 'Renew from the Billing page to switch your paid features back on.',
    next: 'Your plan becomes active again.',
    severity: 'high',
  },
];

const FAQ_ENTRIES: FaqEntry[] = [
  {
    question: 'How long does approval take?',
    answer:
      'Ads on the Free plan are reviewed by our team. You will get a message when yours is approved or needs changes. The ad platform can also review it after you publish.',
  },
  {
    question: 'Can I edit an ad after publishing?',
    answer:
      'Yes, from your dashboard. Changes to a published ad may need approval again, depending on what changed.',
  },
  {
    question: 'Do AI suggestions apply automatically?',
    answer: 'No. You choose what to use, and you decide whether to publish.',
  },
  {
    question: 'Is my data secure?',
    answer:
      'Data is encrypted in transit and at rest. Your results and enquiries are private to your business.',
  },
  {
    question: 'What happens to my AI credits when my plan renews?',
    answer: "They reset to your plan's allowance. Unused credits do not carry over.",
  },
  {
    question: 'How do I contact support?',
    answer: 'Use the contact form or email us. We aim to reply within 24 hours.',
  },
];



const OVERVIEW_MEDIA: MediaBlock = {
  title: 'Dashboard overview',
  description: 'Your Adverteese dashboard.',
  type: 'image',
  src: '/doc/dashboard.png',
  alt: 'Adverteese dashboard overview',
};

const GETTING_STARTED_MEDIA: MediaBlock = {
  title: 'Sign up',
  description: 'Create your account and confirm your email.',
  type: 'image',
  src: '/doc/signup.png',
  alt: 'Adverteese onboarding checklist',
};

const severityStyles: Record<TroubleshootingRowData['severity'], string> = {
  high: 'border-destructive/40 bg-destructive/10 text-destructive dark:bg-destructive/20',
  medium:
    'border-amber-300/60 bg-amber-50 text-amber-800 dark:bg-amber-300/10 dark:text-amber-100',
  low:
    'border-emerald-300/60 bg-emerald-50 text-emerald-800 dark:bg-emerald-300/10 dark:text-emerald-100',
};

const FeatureCard = ({ title, description, icon: Icon, items }: FeatureCardData) => (
  <div className="rounded-3xl border border-border bg-card p-6 shadow-sm transition-colors">
    <div className="flex items-center gap-3">
      <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Icon className="h-5 w-5" />
      </span>
      <div>
        <h3 className="text-lg font-semibold">{title}</h3>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
    </div>
    <ul className="mt-4 space-y-1 text-sm text-muted-foreground">
      {items.map((item) => (
        <li key={`${title}-${item.label}`}>
          <strong>{item.label}:</strong> {item.value}
        </li>
      ))}
    </ul>
  </div>
);

const FeatureDetailCard = ({ title, description, items }: FeatureDetailCardData) => (
  <div className="rounded-3xl border border-border bg-card p-6 shadow-sm transition-colors">
    <h3 className="text-lg font-semibold">{title}</h3>
    <p className="mt-1 text-sm text-muted-foreground">{description}</p>
    <ul className="mt-4 space-y-1 text-sm text-muted-foreground">
      {items.map((item) => (
        <li key={`${title}-${item.label}`}>
          <strong>{item.label}:</strong> {item.value}
        </li>
      ))}
    </ul>
  </div>
);

const MediaCallout = ({
  title,
  description,
  media,
  items,
}: {
  title: string;
  description?: string;
  media?: ReactNode;
  items?: LabeledItem[];
}) => (
  <div className="mt-6 rounded-3xl border border-border bg-card p-5 shadow-sm transition-colors">
    <p className="font-semibold">{title}</p>
    {description && <p className="text-sm text-muted-foreground">{description}</p>}
    {media && <div className="mt-4 overflow-hidden rounded-xl border bg-background">{media}</div>}
    {items && (
      <ul className="mt-4 space-y-1 text-sm text-muted-foreground">
        {items.map((item) => (
          <li key={`${title}-${item.label}`}>
            <strong>{item.label}:</strong> {item.value}
          </li>
        ))}
      </ul>
    )}
  </div>
);

const TimelineStep = ({
  step,
  title,
  tag,
  description,
  bullets,
  media,
}: Omit<UsageStep, 'media'> & { media?: ReactNode }) => (
  <div className="rounded-3xl border border-border bg-card p-6 shadow-sm transition-colors">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-lg font-semibold text-primary">
          {step}
        </span>
        <div>
          <h3 className="text-lg font-semibold">{title}</h3>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
      </div>
      <Badge variant="secondary" className="bg-primary/10 text-primary">
        {tag}
      </Badge>
    </div>
    <ul className="mt-4 space-y-1 text-sm text-muted-foreground">
      {bullets.map((bullet) => (
        <li key={`${title}-${bullet.label}`}>
          <strong>{bullet.label}:</strong> {bullet.value}
        </li>
      ))}
    </ul>
    {media}
  </div>
);

const TroubleshootingRow = ({ issue, action, next, severity }: TroubleshootingRowData) => (
  <div className="rounded-3xl border border-border bg-card p-5 shadow-sm transition-colors">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="text-base font-semibold">{issue}</h3>
      <span
        className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold ${severityStyles[severity]}`}
      >
        <AlertTriangle className="h-3.5 w-3.5" />
        {severity === 'high'
          ? 'High priority'
          : severity === 'medium'
            ? 'Needs attention'
            : 'Low priority'}
      </span>
    </div>
    <p className="mt-2 text-sm text-muted-foreground">
      <strong>What to do:</strong> {action}
    </p>
    <p className="text-sm text-muted-foreground">
      <strong>What you should see next:</strong> {next}
    </p>
  </div>
);

const Doc = () => {
  const [selectedSection, setSelectedSection] = useState<string>(DOC_SECTIONS[0].id);
  const [tocOpen, setTocOpen] = useState(false);
  const [helpfulResponse, setHelpfulResponse] = useState<'up' | 'down' | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]) {
          setSelectedSection(visible[0].target.id);
        }
      },
      { rootMargin: '-40% 0px -40%', threshold: 0.25 },
    );

    DOC_SECTIONS.forEach((section) => {
      const element = document.getElementById(section.id);
      if (element) observer.observe(element);
    });

    return () => observer.disconnect();
  }, []);

  const handleHelpfulClick = useCallback((value: 'up' | 'down') => {
    setHelpfulResponse((prev) => (prev === value ? null : value));
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hash = window.location.hash.replace('#', '');
    if (!hash) return;
    const element = document.getElementById(hash);
    if (!element) return;
    setSelectedSection(hash);
    setTimeout(() => {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 250);
  }, []);

  const handleNavClick = useCallback((id: string) => {
    setSelectedSection(id);
    setTocOpen(false);
    if (typeof window === 'undefined') return;
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
      window.history.replaceState(null, '', `#${id}`);
    }
  }, []);

  const handleSaveAsPdf = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  }, []);

  const renderMedia = useCallback((config?: MediaBlock) => {
    if (!config) return null;
    const mediaNode =
      config.type === 'video' ? (
        <CustomVideoPlayer src={config.src} className="h-64 w-full md:h-80" />
      ) : (
        <Image unoptimized width={1200} height={800} src={config.src} alt={config.alt || config.title} className="w-full object-cover" />
      );

    return (
      <MediaCallout
        key={config.title}
        title={config.title}
        description={config.description}
        media={mediaNode}
        items={config.items}
      />
    );
  }, []);

  const sectionComponents = useMemo<Record<string, ReactNode>>(
    () => ({
      overview: (
        <section className={SECTION_CARD_CLASS} key="overview" id="overview">
          <h2 className="text-2xl font-semibold mb-3">Overview / Introduction</h2>
          <div className="space-y-3 text-muted-foreground">
            <p>
              Adverteese is a single workspace to create, launch, and track ads across Google,
              Meta, TikTok, and YouTube without juggling multiple tools. AI helps with copy,
              images, and targeting ideas.
            </p>
            <ul className="list-disc list-inside space-y-1">
              <li>Create one ad and choose the channels where it runs.</li>
              <li>
                Built-in checks: ads are approved before they go live, and every status change is recorded.
              </li>
              <li>See results for your own ads, and learn from them to make the next ones better.</li>
            </ul>
          </div>
          {renderMedia(OVERVIEW_MEDIA)}
        </section>
      ),
      'key-features': (
        <section className={SECTION_CARD_CLASS} key="key-features" id="key-features">
          <h2 className="text-2xl font-semibold mb-4">Key Features</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {FEATURE_CARDS.map((card) => (
              <FeatureCard key={card.title} {...card} />
            ))}
          </div>
        </section>
      ),
      'getting-started': (
        <section className={SECTION_CARD_CLASS} key="getting-started" id="getting-started">
          <h2 className="text-2xl font-semibold mb-4">Getting Started</h2>
          <ol className="list-decimal list-inside space-y-4 text-muted-foreground">
            <li>
              Create your account and confirm your email.
            </li>
            <li>
              Start on the Free plan, or choose a paid plan on the Pricing page.
            </li>
            <li>
              In Settings, connect the ad accounts you want to publish through (Google, Meta, TikTok or YouTube). Ad spend is paid to the ad platform through your own account.
            </li>
          </ol>
          
          {renderMedia(GETTING_STARTED_MEDIA)}
        </section>
      ),
      'usage-guide': (
        <section className={SECTION_CARD_CLASS} key="usage-guide" id="usage-guide">
          <h2 className="text-2xl font-semibold mb-4">Step-by-Step Usage Guide</h2>
          <div className="space-y-6">
            {USAGE_STEPS.map((step) => (
              <TimelineStep key={step.title} {...step} media={renderMedia(step.media)} />
            ))}
          </div>
        </section>
      ),
      'feature-details': (
        <section className={SECTION_CARD_CLASS} key="feature-details" id="feature-details">
          <h2 className="text-2xl font-semibold mb-4">How Each Feature Works</h2>
          <div className="space-y-4">
            {FEATURE_DETAILS.map((card) => (
              <FeatureDetailCard key={card.title} {...card} />
            ))}
          </div>
        </section>
      ),
      troubleshooting: (
        <section className={SECTION_CARD_CLASS} key="troubleshooting" id="troubleshooting">
          <h2 className="text-2xl font-semibold mb-4">Troubleshooting</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {TROUBLESHOOTING_ROWS.map((row) => (
              <TroubleshootingRow key={row.issue} {...row} />
            ))}
          </div>
          <div className="mt-4 rounded-2xl border-l-4 border-amber-400 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-400/80 dark:bg-amber-400/10 dark:text-amber-100">
            <strong>Tip:</strong> If a publish fails, note the ad name and the message you see,
            then contact support so we can help faster.
          </div>
        </section>
      ),
      faqs: (
        <section className={SECTION_CARD_CLASS} key="faqs" id="faqs">
          <h2 className="text-2xl font-semibold mb-4">FAQs</h2>
          <Accordion type="single" collapsible className="space-y-3">
            {FAQ_ENTRIES.map((faq) => (
              <AccordionItem
                key={faq.question}
                value={faq.question}
                className="rounded-2xl border bg-muted/40 px-4"
              >
                <AccordionTrigger className="text-left text-base font-semibold hover:no-underline">
                  {faq.question}
                </AccordionTrigger>
                <AccordionContent className="text-sm text-muted-foreground">
                  {faq.answer}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>
      ),
    }),
    [renderMedia],
  );

  const orderedSections = useMemo(
    () =>
      DOC_SECTIONS.map(({ id }) => sectionComponents[id]).filter((section): section is ReactNode =>
        Boolean(section),
      ),
    [sectionComponents],
  );

  const sidebarNav = (
    <ScrollArea className="max-h-[65vh] pr-3">
      <div className="space-y-5">
        <Button
          type="button"
          variant="outline"
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border/70 px-3 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted/40 dark:border-border/50"
        >
          <Filter className="h-4 w-4" />
          Filter topics
        </Button>
        {DOC_NAV_GROUPS.map((group) => (
          <div key={group.title} className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {group.title}
            </p>
            <div className="space-y-1.5">
              {group.sections.map((sectionId) => {
                const label = DOC_SECTION_LABELS[sectionId];
                if (!label) return null;
                const isActive = selectedSection === sectionId;
                return (
                  <Button
                    key={sectionId}
                    type="button"
                    variant="ghost"
                    onClick={() => handleNavClick(sectionId)}
                    className={`flex h-auto w-full items-center justify-start gap-3 rounded-xl border px-3 py-2 text-left text-sm font-medium transition ${
                      isActive
                        ? 'border-primary/30 bg-primary/10 text-primary'
                        : 'border-transparent text-muted-foreground hover:border-border/60 hover:bg-muted/30'
                    }`}
                  >
                    <span
                      className={`h-7 w-1 rounded-full ${isActive ? 'bg-primary' : 'bg-transparent'}`}
                    />
                    <span className="flex-1 truncate">{label}</span>
                    {isActive && <Bookmark className="h-3.5 w-3.5 text-primary" />}
                  </Button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </ScrollArea>
  );

  const rightRailNav = (
    <nav className="space-y-1 text-sm">
      {DOC_SECTIONS.map((section) => {
        const isActive = selectedSection === section.id;
        return (
          <Button
            key={section.id}
            type="button"
            variant="ghost"
            onClick={() => handleNavClick(section.id)}
            className={`flex h-auto w-full items-center justify-start gap-3 rounded-md px-1 py-1.5 text-left transition ${
              isActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
            }`}
            aria-current={isActive ? 'true' : undefined}
          >
            <span
              className={`h-8 w-0.5 rounded-full ${isActive ? 'bg-primary' : 'bg-border/70'}`}
            />
            <span className="truncate text-sm">{section.label}</span>
          </Button>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navigation />
      <main className="mx-auto max-w-6xl px-4 py-12 lg:px-8">
        <div className="mb-6 flex items-center justify-between lg:hidden">
          <Button
            variant="outline"
            className="flex w-full items-center justify-between rounded-2xl border border-border bg-card text-sm font-medium shadow-sm transition-colors"
            onClick={() => setTocOpen(true)}
          >
            Guides navigation
            <ChevronsUpDown className="h-4 w-4" />
          </Button>
        </div>
        <Sheet open={tocOpen} onOpenChange={setTocOpen}>
          <SheetContent side="left" className="w-full sm:max-w-sm">
            <SheetHeader className="mb-4">
              <SheetTitle>Guides navigation</SheetTitle>
            </SheetHeader>
            {sidebarNav}
            <div className="mt-6 rounded-2xl border border-border bg-muted/40 p-4 transition-colors">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                On this page
              </p>
              <div className="mt-3">{rightRailNav}</div>
            </div>
          </SheetContent>
        </Sheet>
        <div className="lg:grid lg:grid-cols-[260px,minmax(0,1fr),220px] lg:gap-8">
         

          <div className="lg:col-span-2 lg:min-w-0">
            <section className="rounded-3xl border border-border bg-card shadow-sm transition-colors">
              <div className="border-b border-border/60 px-6 py-4 text-sm text-muted-foreground lg:px-8">
                <nav className="flex flex-wrap items-center gap-1">
                  {DOC_BREADCRUMBS.map((crumb, index) => {
                    const isLast = index === DOC_BREADCRUMBS.length - 1;
                    return (
                      <span key={crumb.label} className="flex items-center gap-1">
                        {index !== 0 && <ChevronRight className="h-4 w-4 text-muted-foreground/70" />}
                        {isLast ? (
                          <span className="font-medium text-foreground">{crumb.label}</span>
                        ) : (
                          <Link to={crumb.href} className="hover:text-foreground">
                            {crumb.label}
                          </Link>
                        )}
                      </span>
                    );
                  })}
                </nav>
              </div>
              <div className="px-6 py-8 lg:px-8">
                <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
                  <div className="space-y-4">
                    <Badge
                      variant="outline"
                      className="w-fit border-primary/30 bg-primary/10 text-primary"
                    >
                      Guides · Ad Builder
                    </Badge>
                    <div>
                      <h1 className="text-3xl font-semibold text-foreground md:text-4xl">
                        Create, publish and learn from your ads with Adverteese
                      </h1>
                      <p className="mt-3 text-base text-muted-foreground">
                        Follow this guide to create an ad, generate creative with AI, publish it, and
                        check your results across Google, Meta, TikTok, and YouTube from a
                        single workspace.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-3 text-sm text-muted-foreground">
                      <span className="inline-flex items-center gap-2 rounded-full bg-muted/40 px-3 py-1">
                        <BookOpen className="h-4 w-4 text-primary" />
                        Documentation
                      </span>
                      <span className="inline-flex items-center gap-2 rounded-full bg-muted/40 px-3 py-1">
                        <Sparkles className="h-4 w-4 text-primary" />
                        AI + Automation
                      </span>
                      <span className="inline-flex items-center gap-2 rounded-full bg-muted/40 px-3 py-1">
                        Last updated 2 days ago
                      </span>
                    </div>
                  </div>
                  <div className="space-y-3 lg:text-right">
                    <p className="text-sm font-medium text-muted-foreground">Was this helpful?</p>
                    <div className="flex gap-2 lg:justify-end">
                      <Button
                        variant="outline"
                        size="sm"
                        className={`gap-2 ${helpfulResponse === 'up' ? 'border-primary bg-primary/10 text-primary' : ''}`}
                        onClick={() => handleHelpfulClick('up')}
                      >
                        <ThumbsUp className="h-4 w-4" />
                        Yes
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className={`gap-2 ${helpfulResponse === 'down' ? 'border-primary bg-primary/10 text-primary' : ''}`}
                        onClick={() => handleHelpfulClick('down')}
                      >
                        <ThumbsDown className="h-4 w-4" />
                        No
                      </Button>
                    </div>
                    <div className="flex flex-wrap gap-2 lg:justify-end">
                      <Button
                        variant="outline"
                        size="sm"
                        className="gap-2"
                        onClick={handleSaveAsPdf}
                      >
                        <Download className="h-4 w-4" />
                        Save PDF
                      </Button>
                      <Button variant="outline" size="sm" className="gap-2">
                        <Send className="h-4 w-4" />
                        Send feedback
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="gap-2 border border-border"
                        asChild
                      >
                        <Link to="/ads/create" className="flex items-center gap-2">
                          <PlayCircle className="h-4 w-4" />
                          Open builder
                        </Link>
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="rounded-full border border-border text-muted-foreground transition-colors hover:text-primary"
                      >
                        <Bookmark className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </div>
                <div className="mt-6 flex flex-wrap gap-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <span>Reading time · 10 minutes</span>
                  <span>Applies to Google, Meta, TikTok, YouTube</span>
                  <span>Version 2024.04</span>
                </div>
                <div className="mt-6 rounded-2xl border border-primary/30 bg-primary/10 p-5 text-sm text-primary">
                  <div className="flex items-center gap-2 font-semibold">
                    <FlaskConical className="h-4 w-4" />
                    Preview
                  </div>
                  <p className="mt-2">
                    This feature follows the Early Access terms in our service agreement. Expect UI
                    changes and limited support until general availability.
                  </p>
                </div>
                <div className="mt-6 grid gap-4 md:grid-cols-3">
                  {HERO_STATS.map((stat) => (
                    <div
                      key={stat.label}
                      className="rounded-2xl border border-border bg-muted/40 p-4 transition-colors"
                    >
                      <p className="text-xs font-semibold uppercase text-muted-foreground">
                        {stat.label}
                      </p>
                      <p className="mt-2 text-base font-medium text-foreground">{stat.value}</p>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            <div className="mt-12 space-y-12">{orderedSections}</div>
          </div>
          <aside className="mt-10 hidden xl:block">
            <div className="sticky top-24 rounded-3xl border border-border bg-card p-4 shadow-sm transition-colors">
              <p className="text-sm font-semibold text-primary">On this page</p>
              <div className="mt-3 border-l border-primary/30 pl-3">{rightRailNav}</div>
            </div>
          </aside>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default Doc;




