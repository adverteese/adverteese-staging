'use client';

import Image from 'next/image';

import Navigation from '@/components/ui/navigation';
import Footer from '@/components/ui/footer';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Users, Zap, Award } from 'lucide-react';

const About = () => {
  const team = [
    {
      name: 'Mary Dappa',
      role: 'Founder & Project Lead',
      image: '/mya.jpg',
    },
    {
      name: 'Adeyemi Adelakun',
      role: 'Operations & Delivery Lead',
      image: '/Adeyemi.jpeg',
    },
    {
      name: 'Victor J. Tounaregha',
      role: 'Dev Engineer',
      image: '/victor.jpg',
    },
    {
      name: 'David Adesina',
      role: 'AI Automation Lead',
      image: null as string | null,
    },
  ];

  const values = [
    {
      icon: <Zap className="h-8 w-8 text-primary" />,
      title: 'Innovation',
      description: "We constantly push the boundaries of what's possible in digital advertising.",
    },
    {
      icon: <Users className="h-8 w-8 text-primary" />,
      title: 'Customer First',
      description: 'Every decision we make is centered around delivering value to our customers.',
    },
    {
      icon: <Award className="h-8 w-8 text-primary" />,
      title: 'Excellence',
      description:
        'We strive for excellence in everything we do, from creative quality to customer service.',
    },
  ];

  return (
    <div className="min-h-screen">
      <Navigation />

      {/* Hero Section */}
      <div className="text-center px-4 py-12">
        <h1 className="text-5xl lg:text-6xl font-bold font-poppins bg-gradient-to-r from-foreground via-foreground/80 to-foreground/60 bg-clip-text text-transparent mb-6 leading-tight">
          About Adverteese
        </h1>
        <p className="text-xl text-muted-foreground max-w-3xl mx-auto leading-relaxed font-inter">
          Empowering businesses to create impactful digital advertising campaigns with the power of
          AI and data-driven insights.
        </p>
      </div>

      {/* Mission Section */}
      <section className="py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <div>
              <h2 className="text-3xl md:text-4xl font-bold text-foreground mb-6">Our Mission</h2>
              <p className="text-lg text-muted-foreground mb-6">
                At Adverteese, we believe that every business deserves access to powerful,
                intelligent advertising tools. Our mission is to democratize digital marketing by
                making AI-powered advertising creation simple, affordable, and effective for
                businesses of all sizes.
              </p>
              <p className="text-lg text-muted-foreground mb-8">
                Adverteese was incorporated in 2025. We are a young company, and our small team
                combines expertise in artificial intelligence, digital marketing, and user
                experience design to build tools that help small businesses advertise with
                confidence.
              </p>
              <a href="/auth">
                <Button size="lg">Join Our Journey</Button>
              </a>
            </div>
            <div className="relative">
              <Image unoptimized width={1200} height={800}
                src="/2150167426.jpg"
                alt="Team collaboration"
                className="rounded-lg shadow-card"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Journey Section */}
      <section className="py-16 bg-secondary">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-3xl md:text-4xl font-bold text-foreground mb-4">
              Your Journey With Us
            </h2>
            <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
              Discover how we transform your advertising vision into reality.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="group text-center p-6 bg-background rounded-xl shadow-card hover:shadow-card-hover transition-all duration-300 hover:scale-105">
              <div className="mb-6 flex justify-center">
                <div className="w-16 h-16 bg-gradient-primary rounded-full flex items-center justify-center text-white text-2xl font-bold group-hover:scale-110 transition-transform">
                  1
                </div>
              </div>
              <h3 className="text-xl font-semibold mb-3">Create</h3>
              <p className="text-muted-foreground">
                Design your ad with our intuitive tools or let AI generate the perfect campaign for
                your business.
              </p>
            </div>

            <div className="group text-center p-6 bg-background rounded-xl shadow-card hover:shadow-card-hover transition-all duration-300 hover:scale-105">
              <div className="mb-6 flex justify-center">
                <div className="w-16 h-16 bg-gradient-accent rounded-full flex items-center justify-center text-white text-2xl font-bold group-hover:scale-110 transition-transform">
                  2
                </div>
              </div>
              <h3 className="text-xl font-semibold mb-3">Optimize</h3>
              <p className="text-muted-foreground">
                Our platform analyzes performance data to continuously improve your ad targeting and
                effectiveness.
              </p>
            </div>

            <div className="group text-center p-6 bg-background rounded-xl shadow-card hover:shadow-card-hover transition-all duration-300 hover:scale-105">
              <div className="mb-6 flex justify-center">
                <div className="w-16 h-16 bg-gradient-to-br from-success to-warning rounded-full flex items-center justify-center text-white text-2xl font-bold group-hover:scale-110 transition-transform">
                  3
                </div>
              </div>
              <h3 className="text-xl font-semibold mb-3">Succeed</h3>
              <p className="text-muted-foreground">
                Watch your business grow with increased engagement, conversions, and ROI from your
                advertising campaigns.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Values Section */}
      <section className="py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold text-foreground mb-4">Our Values</h2>
            <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
              The principles that guide everything we do.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {values.map((value, index) => (
              <Card key={index} className="shadow-card text-center">
                <CardHeader>
                  <div className="mb-4 flex justify-center">{value.icon}</div>
                  <CardTitle className="text-xl">{value.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription className="text-base">{value.description}</CardDescription>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Team Section */}
      <section className="py-20 bg-secondary/60">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-12">
            <p className="text-xs uppercase tracking-[0.3em] text-muted-foreground mb-4">
              Leadership
            </p>
            <h2 className="text-4xl md:text-5xl font-semibold font-poppins text-foreground mb-4">
              Meet Our Team
            </h2>
            <p className="text-lg text-muted-foreground max-w-2xl">
              The passionate people behind Adverteese.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 border-y border-foreground/10 py-10">
            {team.map((member, index) => (
              <div key={index} className="group">
                <div className="overflow-hidden rounded-lg bg-background shadow-card">
                  {member.image ? (
                    <Image unoptimized width={1200} height={800}
                      src={member.image}
                      alt={member.name}
                      className="h-72 w-full object-cover grayscale transition duration-500 group-hover:grayscale-0 group-hover:scale-[1.02]"
                    />
                  ) : (
                    <div
                      className="flex h-72 w-full items-center justify-center bg-muted text-5xl font-semibold text-muted-foreground"
                      aria-label={member.name}
                    >
                      {member.name
                        .split(' ')
                        .map((part) => part[0])
                        .slice(0, 2)
                        .join('')}
                    </div>
                  )}
                </div>
                <div className="mt-5">
                  <CardTitle className="text-lg">{member.name}</CardTitle>
                  <CardDescription className="text-xs uppercase tracking-[0.2em] text-muted-foreground mt-2">
                    {member.role}
                  </CardDescription>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-3xl md:text-4xl font-bold text-foreground mb-6">
            Ready to Transform Your Advertising?
          </h2>
          <p className="text-xl text-muted-foreground mb-8">
            Be among the first businesses to use Adverteese to create better ads and drive real
            results.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <a href="/auth">
              <Button size="lg">Get Started Free</Button>
            </a>
            <a href="https://cal.com/adverteese/30min">
              <Button size="lg" variant="outline">
                Schedule a Consultation
              </Button>
            </a>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
};

export default About;


