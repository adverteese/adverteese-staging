'use client';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Link } from '@/lib/navigation';
import { Play } from 'lucide-react';

const steps = [
  {
    title: 'Create your free account',
    text: 'Sign up with your email. It takes about a minute and no card is needed to look around.',
  },
  {
    title: 'Tell us about your business',
    text: 'Add your business name, what you sell and who you want to reach. Anabel, our AI assistant, uses this to write ads that fit you.',
  },
  {
    title: 'Create an ad',
    text: 'Choose Create Ad, add your photo or video and a short description. Anabel suggests headlines, wording and an audience for you to edit.',
  },
  {
    title: 'Review and approve',
    text: 'Nothing goes live until you say so. Check the preview, change anything you like, then approve it. Our team also checks ads meet the platform rules.',
  },
  {
    title: 'We publish it for you',
    text: 'Once approved, your ad is sent to the platforms you chose, such as Facebook, Instagram, Google, YouTube or TikTok.',
  },
  {
    title: 'Watch your results',
    text: 'Open Analytics to see views, clicks and enquiries, and use Messages to follow up with people who get in touch.',
  },
];

const WatchDemoDialog = ({ signedIn }: { signedIn: boolean }) => (
  <Dialog>
    <DialogTrigger asChild>
      <Button
        variant="outline"
        size="lg"
        className="group px-8 py-4 text-lg font-semibold border-2 hover:border-primary/50 hover:bg-primary/5 transition-all duration-300"
      >
        <Play className="mr-2 h-5 w-5" />
        Watch Demo
      </Button>
    </DialogTrigger>
    <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>How Adverteese works</DialogTitle>
        <DialogDescription>From sign-up to your first ad in six simple steps.</DialogDescription>
      </DialogHeader>
      <ol className="space-y-4">
        {steps.map((step, i) => (
          <li key={step.title} className="flex gap-3">
            <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
              {i + 1}
            </span>
            <div>
              <p className="font-medium">{step.title}</p>
              <p className="text-sm text-muted-foreground">{step.text}</p>
            </div>
          </li>
        ))}
      </ol>
      <Link to={signedIn ? '/dashboard' : '/auth?tab=signup'}>
        <Button className="w-full">{signedIn ? 'Go to Dashboard' : 'Start free'}</Button>
      </Link>
    </DialogContent>
  </Dialog>
);

export default WatchDemoDialog;
