-- Ensure ad and blog categories can be differentiated and populate sensible defaults
alter table public.ad_categories
    add column if not exists category_type text not null default 'ad';

alter table public.ad_categories
    add constraint ad_categories_category_type_check
        check (category_type in ('ad', 'blog'));

update public.ad_categories
   set category_type = coalesce(category_type, 'ad');

-- Seed default ad categories (realistic industry buckets)
insert into public.ad_categories (name, slug, description, is_active, category_type)
select 'Retail & E-commerce', 'retail-ecommerce', 'Online and brick-and-mortar stores selling physical products.', true, 'ad'
where not exists (
    select 1 from public.ad_categories
    where slug = 'retail-ecommerce'
);

insert into public.ad_categories (name, slug, description, is_active, category_type)
select 'Health & Wellness', 'health-wellness', 'Gyms, clinics, supplements, and wellness products or services.', true, 'ad'
where not exists (
    select 1 from public.ad_categories
    where slug = 'health-wellness'
);

insert into public.ad_categories (name, slug, description, is_active, category_type)
select 'Financial Services', 'financial-services', 'Banks, fintech apps, insurance, lending, and investment services.', true, 'ad'
where not exists (
    select 1 from public.ad_categories
    where slug = 'financial-services'
);

insert into public.ad_categories (name, slug, description, is_active, category_type)
select 'Education & Training', 'education-training', 'Schools, e-learning platforms, tutoring, and certification programs.', true, 'ad'
where not exists (
    select 1 from public.ad_categories
    where slug = 'education-training'
);

insert into public.ad_categories (name, slug, description, is_active, category_type)
select 'Real Estate', 'real-estate', 'Residential and commercial listings, agents, property management, and rentals.', true, 'ad'
where not exists (
    select 1 from public.ad_categories
    where slug = 'real-estate'
);

insert into public.ad_categories (name, slug, description, is_active, category_type)
select 'Automotive', 'automotive', 'Dealerships, auto services, accessories, and vehicle marketplaces.', true, 'ad'
where not exists (
    select 1 from public.ad_categories
    where slug = 'automotive'
);

insert into public.ad_categories (name, slug, description, is_active, category_type)
select 'Technology & Software', 'technology-software', 'SaaS products, apps, hardware, and IT service providers.', true, 'ad'
where not exists (
    select 1 from public.ad_categories
    where slug = 'technology-software'
);

insert into public.ad_categories (name, slug, description, is_active, category_type)
select 'Food & Beverage', 'food-beverage', 'Restaurants, cafes, packaged foods, beverages, and meal delivery.', true, 'ad'
where not exists (
    select 1 from public.ad_categories
    where slug = 'food-beverage'
);

insert into public.ad_categories (name, slug, description, is_active, category_type)
select 'Beauty & Personal Care', 'beauty-personal-care', 'Salons, cosmetics, skincare, and grooming products.', true, 'ad'
where not exists (
    select 1 from public.ad_categories
    where slug = 'beauty-personal-care'
);

insert into public.ad_categories (name, slug, description, is_active, category_type)
select 'Home Services', 'home-services', 'Contractors, cleaning, maintenance, and improvement services.', true, 'ad'
where not exists (
    select 1 from public.ad_categories
    where slug = 'home-services'
);

insert into public.ad_categories (name, slug, description, is_active, category_type)
select 'Travel & Hospitality', 'travel-hospitality', 'Hotels, tours, airlines, and local attractions.', true, 'ad'
where not exists (
    select 1 from public.ad_categories
    where slug = 'travel-hospitality'
);

insert into public.ad_categories (name, slug, description, is_active, category_type)
select 'Entertainment & Media', 'entertainment-media', 'Streaming, gaming, events, publications, and media companies.', true, 'ad'
where not exists (
    select 1 from public.ad_categories
    where slug = 'entertainment-media'
);

insert into public.ad_categories (name, slug, description, is_active, category_type)
select 'Professional Services', 'professional-services', 'Agencies, consultants, legal, and B2B service providers.', true, 'ad'
where not exists (
    select 1 from public.ad_categories
    where slug = 'professional-services'
);

insert into public.ad_categories (name, slug, description, is_active, category_type)
select 'Events & Experiences', 'events-experiences', 'Festivals, conferences, venues, and experiential marketing.', true, 'ad'
where not exists (
    select 1 from public.ad_categories
    where slug = 'events-experiences'
);

insert into public.ad_categories (name, slug, description, is_active, category_type)
select 'Nonprofit & Causes', 'nonprofit-causes', 'Charities, NGOs, community programs, and fundraisers.', true, 'ad'
where not exists (
    select 1 from public.ad_categories
    where slug = 'nonprofit-causes'
);

-- Seed canonical blog categories under the blog type
insert into public.ad_categories (name, slug, description, is_active, category_type)
select 'Company News', 'company-news', 'Product launches, leadership updates, and organizational milestones.', true, 'blog'
where not exists (
    select 1 from public.ad_categories
    where slug = 'company-news' and category_type = 'blog'
);

insert into public.ad_categories (name, slug, description, is_active, category_type)
select 'Marketing Insights', 'marketing-insights', 'Strategies, trends, and performance insights from campaigns.', true, 'blog'
where not exists (
    select 1 from public.ad_categories
    where slug = 'marketing-insights' and category_type = 'blog'
);

insert into public.ad_categories (name, slug, description, is_active, category_type)
select 'Customer Stories', 'customer-stories', 'Case studies and success stories from advertisers and partners.', true, 'blog'
where not exists (
    select 1 from public.ad_categories
    where slug = 'customer-stories' and category_type = 'blog'
);

insert into public.ad_categories (name, slug, description, is_active, category_type)
select 'Guides & Tutorials', 'guides-tutorials', 'Step-by-step walkthroughs and best practices for campaign creators.', true, 'blog'
where not exists (
    select 1 from public.ad_categories
    where slug = 'guides-tutorials' and category_type = 'blog'
);

insert into public.ad_categories (name, slug, description, is_active, category_type)
select 'Industry News', 'industry-news', 'Highlights from the advertising, media, and technology landscape.', true, 'blog'
where not exists (
    select 1 from public.ad_categories
    where slug = 'industry-news' and category_type = 'blog'
);
