import Image from 'next/image';
import { Link } from '@/lib/navigation';
import { Facebook, Instagram, Linkedin, Mail, MapPin } from 'lucide-react';
import { XLogo } from '@/components/ui/X';
import SubscribeForm from '@/components/SubscribeForm';
const Footer = () => {
  return (
    <footer className="bg-secondary border-t border-border">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-8">
          {/* Company Info */}
          <div className="space-y-4">
            {/* Logo */}
            <Link to="/" className="flex items-center space-x-3">
              <Image unoptimized width={1200} height={800}
                src="/38b5c07a-2e3f-4ddd-9440-206215846ee2.png"
                alt="Adverteese Logo"
                className="w-8 h-8 object-contain"
              />
              <span className="text-xl font-bold text-foreground">Adverteese</span>
            </Link>
            <p className="text-muted-foreground text-sm">
              Smart advertising platform that helps businesses run, analyse, and improve
               their ads in one place.
            </p>
            <div className="flex space-x-4">
              <a
                href="https://www.facebook.com/adverteese/"
                className="text-muted-foreground hover:text-primary transition-colors"
              >
                <Facebook className="h-5 w-5" />
              </a>
              <a
                href="https://x.com/Adverteese/"
                className="text-muted-foreground hover:text-primary transition-colors"
                aria-label="Follow us on X (formerly Twitter)"
              >
                <XLogo className="h-5 w-5" />
              </a>
              <a
                href="https://www.instagram.com/adverteese/"
                className="text-muted-foreground hover:text-primary transition-colors"
              >
                <Instagram className="h-5 w-5" />
              </a>
              <a
                href="https://www.linkedin.com/company/adverteese-com/"
                className="text-muted-foreground hover:text-primary transition-colors"
              >
                <Linkedin className="h-5 w-5" />
              </a>
            </div>
          </div>

          {/* Quick Links */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-foreground">Quick Links</h3>
            <ul className="space-y-2">
              <li>
                <Link
                  to="/about"
                  className="text-muted-foreground hover:text-primary transition-colors text-sm"
                >
                  About Us
                </Link>
              </li>
              <li>
                <Link
                  to="/services"
                  className="text-muted-foreground hover:text-primary transition-colors text-sm"
                >
                  Our Services
                </Link>
              </li>
              <li>
                <Link
                  to="/blog"
                  className="text-muted-foreground hover:text-primary transition-colors text-sm"
                >
                  Blog
                </Link>
              </li>
              <li>
                <Link
                  to="/faq"
                  className="text-muted-foreground hover:text-primary transition-colors text-sm"
                >
                  FAQ
                </Link>
              </li>
              <li>
                <Link 
                  to="/doc" 
                  className="text-muted-foreground hover:text-primary transition-colors text-sm">
                  Docs
                </Link>
              </li>
            </ul>
          </div>

          {/* Support */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-foreground">Support</h3>
            <ul className="space-y-2">
              <li>
                <Link
                  to="/contact"
                  className="text-muted-foreground hover:text-primary transition-colors text-sm"
                >
                  Contact Us
                </Link>
              </li>
              <li>
                <Link
                  to="/contact"
                  className="text-muted-foreground hover:text-primary transition-colors text-sm"
                >
                  Help Center
                </Link>
              </li>
              <li>
                <Link
                  to="/privacy"
                  className="text-muted-foreground hover:text-primary transition-colors text-sm"
                >
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link
                  to="/terms"
                  className="text-muted-foreground hover:text-primary transition-colors text-sm"
                >
                  Terms of Service
                </Link>
              </li>
              <li>
                <Link
                  to="/testimonials"
                  className="text-muted-foreground hover:text-primary transition-colors text-sm"
                >
                  Testimonials
                </Link>
              </li>
            </ul>
          </div>

          {/* Newsletter */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-foreground">Newsletter</h3>
            <p className="text-muted-foreground text-sm">Subscribe for updates.</p>
            <SubscribeForm />
          </div>

          {/* Contact Info */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-foreground">Contact Info</h3>
            <div className="space-y-3">
              <div className="flex items-center space-x-3">
                <Mail className="h-4 w-4 text-primary" />
                <span className="text-muted-foreground text-sm">admin@adverteese.com</span>
              </div>
              <div className="flex items-center space-x-3">
                <MapPin className="h-4 w-4 lg:h-8 lg:w-8 text-primary" />
                <span className="text-muted-foreground text-sm">39, Spoolers Road, Paisley, Scotland, United Kingdom</span>
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-border mt-8 pt-8 flex flex-col md:flex-row justify-between items-center">
          <p className="text-muted-foreground text-sm">© {new Date().getFullYear()} ADVERTEESE.COM LTD (SC840012). All rights reserved.</p>
          <div className="flex space-x-4 mt-4 md:mt-0">
            <Link
              to="/privacy"
              className="text-muted-foreground hover:text-primary transition-colors text-sm"
            >
              Privacy Policy
            </Link>
            <Link
              to="/terms"
              className="text-muted-foreground hover:text-primary transition-colors text-sm"
            >
              Terms
            </Link>
            <Link
              to="/privacy#cookies"
              className="text-muted-foreground hover:text-primary transition-colors text-sm"
            >
              Cookies
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
};
export default Footer;


