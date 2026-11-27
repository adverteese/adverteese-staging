'use client';

import Image from 'next/image';
import { useState } from 'react';
import { Link, useLocation, useNavigate } from '@/lib/navigation';
import PrefetchLink from '@/components/PrefetchLink';
import { Button } from '@/components/ui/button';
import {
  Menu,
  User,
  Settings,
  LogOut,
  ChevronRight,
  Home,
  BriefcaseBusiness,
  Megaphone,
  BadgeDollarSign,
  Newspaper,
  Info,
  Mail,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';

const Navigation = () => {
  const [isOpen, setIsOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, userProfile, signOut } = useAuth();

  const isLoggedIn = !!user;
  const userRole = userProfile?.role || 'user';
  const isAdmin = userRole === 'admin' || userRole === 'sub_admin';

  const navItems = [
    { name: 'Home', href: '/', icon: Home },
    { name: 'Services', href: '/services', icon: BriefcaseBusiness },
    { name: 'Ads', href: '/ads', icon: Megaphone },
    { name: 'Pricing', href: '/pricing', icon: BadgeDollarSign },
    { name: 'Blog', href: '/blog', icon: Newspaper },
    { name: 'About', href: '/about', icon: Info },
    { name: 'Contact', href: '/contact', icon: Mail },
  ];

  const isActive = (href: string) => location.pathname === href;

  const handleSignOut = async () => {
    await signOut();
    setIsOpen(false);
  };

  const closeMenuAndNavigate = (to: string) => {
    navigate(to);
    setIsOpen(false);
  };

  return (
    <nav className="border-b border-border sticky top-0 z-50 backdrop-blur-sm bg-background/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          {/* Logo */}
          <Link to="/" className="flex items-center space-x-3">
            <Image unoptimized width={1200} height={800}
              src="/38b5c07a-2e3f-4ddd-9440-206215846ee2.png"
              alt="Adverteese Logo"
              className="w-8 h-8 object-contain"
            />
            <span className="text-xl font-bold text-foreground">Adverteese</span>
          </Link>

          {/* Desktop Navigation */}
          <div className="hidden md:flex items-center space-x-1">
            {navItems.map((item) => (
              <PrefetchLink
                key={item.name}
                to={item.href}
                className={`px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                  isActive(item.href)
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground hover:bg-secondary'
                }`}
              >
                {item.name}
              </PrefetchLink>
            ))}
          </div>

          {/* Desktop Auth Section */}
          <div className="hidden md:flex items-center space-x-4">
            <ThemeToggle />
            {isLoggedIn ? (
              <>
                <Button variant="outline" asChild>
                  <Link to={isAdmin ? '/admin' : '/dashboard'}>
                    {isAdmin ? 'Admin Panel' : 'Dashboard'}
                  </Link>
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="sm" className="relative h-8 w-8 rounded-full">
                      <User className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="w-56" align="end" forceMount>
                    <div className="flex items-center justify-start gap-2 p-2">
                      <div className="flex flex-col space-y-1 leading-none">
                        <p className="font-medium text-sm">
                          {userProfile?.first_name && userProfile?.last_name
                            ? `${userProfile.first_name} ${userProfile.last_name}`
                            : user?.email?.split('@')[0] || 'User'}
                        </p>
                        <p className="w-[200px] truncate text-xs text-muted-foreground">
                          {user?.email}
                        </p>
                      </div>
                    </div>
                    <DropdownMenuSeparator />
                    {!isAdmin && (
                      <DropdownMenuItem onClick={() => navigate('/dashboard')}>
                        <User className="mr-2 h-4 w-4" />
                        Dashboard
                      </DropdownMenuItem>
                    )}
                    {isAdmin && (
                      <DropdownMenuItem onClick={() => navigate('/admin')}>
                        <Settings className="mr-2 h-4 w-4" />
                        Admin Panel
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={handleSignOut}>
                      <LogOut className="mr-2 h-4 w-4" />
                      Sign out
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            ) : (
              <>
                <Button variant="ghost" asChild>
                  <Link to="/auth?tab=signin">Sign In</Link>
                </Button>
                <Button asChild>
                  <Link to="/auth?tab=signup">Get Started</Link>
                </Button>
              </>
            )}
          </div>

          {/* Mobile menu button + sheet */}
          <div className="md:hidden">
            <Sheet open={isOpen} onOpenChange={setIsOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="sm" className="p-2" aria-label="Open mobile menu">
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent
                side="right"
                className="h-dvh w-screen max-w-none border-l-0 bg-background p-0 [&>button]:inline-flex [&>button]:h-12 [&>button]:w-12 [&>button]:items-center [&>button]:justify-center [&>button]:rounded-full [&>button]:border [&>button]:border-border/70 [&>button]:bg-background/90 [&>button]:p-0 [&>button]:leading-none [&>button]:opacity-100 [&>button]:shadow-sm [&>button]:backdrop-blur [&>button>svg]:m-0 [&>button>svg]:h-6 [&>button>svg]:w-6"
              >
                <div className="flex h-full flex-col bg-gradient-to-b from-background via-background to-secondary/20">
                  <SheetHeader className="border-b border-border/50 px-5 py-3 text-left">
                    <SheetTitle className="text-2xl font-black tracking-tight">Menu</SheetTitle>
                    <SheetDescription className="text-sm">
                      Quick access to pages and account actions.
                    </SheetDescription>
                  </SheetHeader>

                  <div className="flex flex-1 flex-col justify-between gap-4 overflow-hidden px-5 py-4">
                    <div className="grid grid-cols-2 gap-2">
                      {navItems.map((item) => (
                        <SheetClose key={item.name} asChild>
                          <PrefetchLink
                            to={item.href}
                            className={`group flex items-center justify-between rounded-xl border px-3 py-3 text-sm font-semibold transition-all ${
                              isActive(item.href)
                                ? 'border-primary bg-primary text-primary-foreground shadow-[0_10px_30px_-12px_hsl(var(--primary)/0.65)]'
                                : 'border-border bg-card/80 text-foreground hover:border-primary/40 hover:bg-card'
                            }`}
                            onClick={() => setIsOpen(false)}
                          >
                            <span className="flex items-center gap-3">
                              <item.icon className="h-4 w-4 shrink-0" />
                              {item.name}
                            </span>
                            <ChevronRight
                              className={`h-4 w-4 transition-transform ${
                                isActive(item.href) ? 'opacity-100' : 'opacity-60 group-hover:translate-x-1'
                              }`}
                            />
                          </PrefetchLink>
                        </SheetClose>
                      ))}
                    </div>

                    <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
                      <div className="mb-3 flex items-center justify-between">
                        <span className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                          Appearance
                        </span>
                        <ThemeToggle />
                      </div>

                      {isLoggedIn ? (
                        <div className="space-y-2">
                          <div className="rounded-xl border border-border/70 bg-secondary/60 px-3 py-3 text-sm text-muted-foreground">
                            Signed in as{' '}
                            <span className="font-semibold text-foreground">
                              {userProfile?.first_name && userProfile?.last_name
                                ? `${userProfile.first_name} ${userProfile.last_name}`
                                : user?.email?.split('@')[0] || 'User'}
                            </span>
                          </div>

                          {!isAdmin && (
                            <Button
                              className="h-11 w-full text-sm font-semibold"
                              onClick={() => closeMenuAndNavigate('/dashboard')}
                            >
                              Dashboard
                            </Button>
                          )}
                          {isAdmin && (
                            <Button
                              className="h-11 w-full text-sm font-semibold"
                              onClick={() => closeMenuAndNavigate('/admin')}
                            >
                              Admin Panel
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            className="h-11 w-full text-sm font-semibold text-destructive hover:bg-destructive/10 hover:text-destructive"
                            onClick={handleSignOut}
                          >
                            Sign out
                          </Button>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <SheetClose asChild>
                            <Button variant="outline" className="h-11 w-full text-sm font-semibold" asChild>
                              <Link to="/auth?tab=signin">Sign In</Link>
                            </Button>
                          </SheetClose>
                          <SheetClose asChild>
                            <Button
                              className="h-11 w-full bg-primary text-sm font-semibold text-primary-foreground shadow-lg hover:opacity-95"
                              asChild
                            >
                              <Link to="/auth?tab=signup">Get Started</Link>
                            </Button>
                          </SheetClose>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </div>
    </nav>
  );
};

export default Navigation;


