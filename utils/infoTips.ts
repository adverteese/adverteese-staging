// Plain-language explanations shown by the (i) icon. Keep each to one or two
// short sentences a small-business owner would understand.
export const INFO_TIPS = {
  metaReporting:
    "Tells Meta (Facebook and Instagram) when someone sends you an enquiry after clicking your ad, so Meta can find more people like them. Off unless you switch it on, and only used when the visitor agrees.",
  metaPixel:
    "Your pixel ID is the number that identifies your business's tracking in Meta Events Manager. It is not a password.",
  metaTestCode:
    "A short code from the Test Events page in Meta Events Manager. While it is filled in, reports show up there as tests only.",
  tracking:
    'Tracking means your website can already tell when someone who clicked your ad enquires or buys (for example Google Analytics, a Meta Pixel or a lead form). Choose Yes only if that is already set up. If not, choose No - Adverteese still records your ad results itself.',
  whatWorked:
    'A short summary of how each ad did, using Adverteese’s own records first and the ad platforms’ numbers second.',
  lessons:
    'Patterns Anabel spotted across your own past ads. Only your ads are used, never anyone else’s. Switch a lesson off and Anabel will ignore it.',
  askAnabel:
    'Ask a plain question about your ads, such as “which ad did best?”. Anabel answers from your results only.',
  audience:
    'Who the ad platforms say saw your ad. Shown per platform and kept private to you.',
  adsPageReport:
    'How your ad did on Adverteese’s own ads page. Shown once an ad has 1,000 or more views.',
  impressions: 'How many times your ad was shown on screen.',
  clickRate: 'Out of everyone who saw the ad, the share who clicked it.',
  enquiry: 'Someone sent you a message through your Adverteese ad page.',
  shareLinks:
    'Copy a link for each place you share your ad. When people open it, Adverteese counts the visit under that place, so you can see which one works best.',
  ctr:
    "Click rate: out of everyone who saw your ad, the share who clicked it. Higher means the ad caught more attention.",
  cpc:
    "Cost per click: on average, how much each click on your ad cost you.",
  spend:
    "How much money has been used on this ad so far.",
  reach:
    "How many different people saw your ad at least once.",
  conversions:
    "Actions you wanted people to take after seeing your ad, such as an enquiry or a sale. Only counted when your website tracking is set up.",
  objective:
    "What you want the ad to achieve, for example more people seeing it, more visits, or more enquiries. Anabel shapes the ad around this.",
  placement:
    "Where your ad appears, such as in a feed, a story or a video. Different places suit different ad shapes.",
  utm:
    "A small label added to your website link so your own website statistics can show visitors who came from this ad.",
  pixel:
    "A small piece of code on your website that tells the ad platform when someone enquires or buys after clicking your ad.",
  retargeting:
    "Showing your ad again to people who already visited your website or looked at your ad.",
  engagementScore:
    "A simple score of how much people interacted with your ad (clicks, shares, taps) compared with how many saw it.",
  estimatedReach:
    "A rough guess of how many people your ad could be shown to with this budget. It is an estimate, not a promise.",
  credits:
    "AI credits pay for things Anabel makes for you, such as images, videos and ad wording. Each one uses a set number of credits.",
  wallet:
    "Money you add to your Adverteese balance. It is used to pay for ads that run on Adverteese’s ad accounts.",
  socialConnections:
    "Linking your own Facebook, Instagram, Google, TikTok or YouTube accounts lets your ads run from them. Adverteese never posts without your approval.",
  publicProfile:
    "When on, other people can see your business profile on Adverteese.",
  showEmail:
    "When on, your email address is visible on your public profile.",
  directMessages:
    "When on, visitors can send you messages through Adverteese.",
  securityAlerts:
    "Emails telling you about sign-ins and changes to your account, so you can spot anything unusual.",
  planFeatures:
    "What is included in your plan, such as how many ads you can make and which premium tools you get.",
  lessonPicker:
    "Lessons Anabel learned from your past ads. Untick one and Anabel ignores it for this ad only. Your standing choices on the analytics page do not change.",
  planningSteps:
    "The extra thinking Anabel does when making an ad: reading the website, planning, choosing an approach and checking the result. Turn it off if something goes wrong and Anabel will write ads the simple way.",
  platformFilter:
    "Show only ads that are also running on this ad platform.",
  contactTap: 'Someone tapped your phone number or email on your Adverteese ad page.',
} as const;

export type InfoTipKey = keyof typeof INFO_TIPS;
