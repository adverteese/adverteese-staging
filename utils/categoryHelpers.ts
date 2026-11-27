type CategorySeedInput = {
  name: string;
  description: string;
};

export type CategorySeed = {
  name: string;
  description: string;
  slug: string;
  category_type: 'ad' | 'blog';
  is_active: boolean;
};

export const generateCategorySlug = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim();

const createSeeds = (category_type: 'ad' | 'blog', items: CategorySeedInput[]): CategorySeed[] =>
  items.map((item) => ({
    ...item,
    slug: generateCategorySlug(item.name),
    category_type,
    is_active: true,
  }));

export const DEFAULT_AD_CATEGORY_SEEDS: CategorySeed[] = createSeeds('ad', [
  {
    name: 'Retail & E-commerce',
    description: 'Online and brick-and-mortar stores selling physical products.',
  },
  {
    name: 'Health & Wellness',
    description: 'Gyms, clinics, supplements, and wellness products or services.',
  },
  {
    name: 'Financial Services',
    description: 'Banks, fintech apps, insurance, lending, and investment services.',
  },
  {
    name: 'Education & Training',
    description: 'Schools, e-learning platforms, tutoring, and certification programs.',
  },
  {
    name: 'Real Estate',
    description: 'Residential and commercial listings, agents, property management, and rentals.',
  },
  {
    name: 'Automotive',
    description: 'Dealerships, auto services, accessories, and vehicle marketplaces.',
  },
  {
    name: 'Technology & Software',
    description: 'SaaS products, apps, hardware, and IT service providers.',
  },
  {
    name: 'Food & Beverage',
    description: 'Restaurants, cafes, packaged foods, beverages, and meal delivery.',
  },
  {
    name: 'Beauty & Personal Care',
    description: 'Salons, cosmetics, skincare, and grooming products.',
  },
  {
    name: 'Home Services',
    description: 'Contractors, cleaning, maintenance, and improvement services.',
  },
  {
    name: 'Travel & Hospitality',
    description: 'Hotels, tours, airlines, and local attractions.',
  },
  {
    name: 'Entertainment & Media',
    description: 'Streaming, gaming, events, publications, and media companies.',
  },
  {
    name: 'Professional Services',
    description: 'Agencies, consultants, legal, and B2B service providers.',
  },
  {
    name: 'Events & Experiences',
    description: 'Festivals, conferences, venues, and experiential marketing.',
  },
  {
    name: 'Nonprofit & Causes',
    description: 'Charities, NGOs, community programs, and fundraisers.',
  },
]);

export const DEFAULT_BLOG_CATEGORY_SEEDS: CategorySeed[] = createSeeds('blog', [
  {
    name: 'Company News',
    description: 'Product launches, leadership updates, and organizational milestones.',
  },
  {
    name: 'Marketing Insights',
    description: 'Strategies, trends, and performance insights from campaigns.',
  },
  {
    name: 'Customer Stories',
    description: 'Case studies and success stories from advertisers and partners.',
  },
  {
    name: 'Guides & Tutorials',
    description: 'Step-by-step walkthroughs and best practices for campaign creators.',
  },
  {
    name: 'Industry News',
    description: 'Highlights from the advertising, media, and technology landscape.',
  },
]);
