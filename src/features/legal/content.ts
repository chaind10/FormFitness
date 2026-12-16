/**
 * In-app summaries of the Terms and Privacy Policy. They describe what this build actually does.
 * The operator must publish the full, lawyer-reviewed documents and set EXPO_PUBLIC_TERMS_URL and
 * EXPO_PUBLIC_PRIVACY_URL so people can read them (see docs/RELEASE_CHECKLIST.md).
 */
export type LegalDoc = 'terms' | 'privacy';

function httpsUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

export const LEGAL_URLS: Record<LegalDoc, string | null> = {
  terms: httpsUrl(process.env.EXPO_PUBLIC_TERMS_URL),
  privacy: httpsUrl(process.env.EXPO_PUBLIC_PRIVACY_URL),
};

export interface LegalSection {
  heading: string;
  body: string[];
}

export const LEGAL_CONTENT: Record<LegalDoc, { title: string; intro: string; sections: LegalSection[] }> = {
  terms: {
    title: 'Terms of Use',
    intro: 'A short summary of the rules for using FORM. The full Terms apply.',
    sections: [
      {
        heading: 'Not medical advice',
        body: [
          'FORM gives general fitness and nutrition information and estimates. It is not a medical device and does not diagnose, treat or prevent any condition.',
          'Talk to a doctor before starting a new exercise or nutrition plan, especially if you are pregnant, have a medical condition, an injury, or a history of disordered eating.',
        ],
      },
      {
        heading: 'Age',
        body: ['You must be at least 13 to use FORM. People under 18 should use FORM with a parent or guardian, and FORM never sets calorie deficits for them.'],
      },
      {
        heading: 'Your account',
        body: [
          'Keep your sign-in details private. You are responsible for activity on your account.',
          'You can export your data or delete your account at any time from Profile → Privacy & data.',
        ],
      },
      {
        heading: 'Food data',
        body: [
          'Food information comes from USDA FoodData Central (public domain) and Open Food Facts (Open Database License). It may contain errors; check labels when accuracy matters to you.',
        ],
      },
    ],
  },
  privacy: {
    title: 'Privacy',
    intro: 'How FORM handles your information. The full Privacy Policy applies.',
    sections: [
      {
        heading: 'What we store',
        body: [
          'Your profile and goals, workouts, food diary, water, body measurements and app settings.',
          'This information is health-related. We use it only to provide FORM to you. We do not sell it or use it for advertising.',
        ],
      },
      {
        heading: 'Where it is stored',
        body: [
          'On your phone, your data is kept in an encrypted database whose key stays in the device keychain or keystore.',
          'When you have an account, data is synced over encrypted connections to our database, where strict access rules mean only your account can read it.',
        ],
      },
      {
        heading: 'Services we use',
        body: [
          'Food searches are sent to USDA FoodData Central and Open Food Facts through our server, without your identity.',
          'If you sign in with Google or Apple, they confirm your identity to us; we receive your email address and, if you share it, your name.',
        ],
      },
      {
        heading: 'Your choices',
        body: [
          'Export all of your data as a file, or permanently delete your account and data, from Profile → Privacy & data.',
          'You can hide weight or calorie numbers throughout the app in Privacy settings.',
        ],
      },
    ],
  },
};
