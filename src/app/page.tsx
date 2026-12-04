import type { Metadata } from 'next';
import Link from 'next/link';
import HomeLayout from '@/components/public/home/HomeLayout';
import DevicePreview from '@/components/public/forum/DevicePreview';
import AudienceSwitcher from '@/components/public/home/AudienceSwitcher';
import Footer from '@/components/public/shared/Footer';
import SoftwareAppJsonLd from '@/components/public/shared/SoftwareAppJsonLd';
import styles from './home.module.css';

export const metadata: Metadata = {
    title: {
        absolute: 'Lynk-X — Event Ticketing & Attendee Forums',
    },
    description: 'Create events, buy tickets and join a dedicated attendee forum for every event with zero app download required.',
    alternates: {
        canonical: '/',
    },
    openGraph: {
        title: 'Lynk-X — Event Ticketing & Attendee Forums',
        description: 'Create events, buy tickets and join a dedicated attendee forum for every event.',
        url: 'https://lynk-x.app',
        siteName: 'Lynk-X',
        locale: 'en_GB',
        images: [
            {
                url: '/og-image.png?v=2',
                width: 1200,
                height: 630,
                alt: 'Lynk-X — Event Ticketing & Attendee Forums',
                type: 'image/png',
            },
        ],
        type: 'website',
    },
    twitter: {
        card: 'summary_large_image',
        title: 'Lynk-X — Event Ticketing & Attendee Forums',
        description: 'Create events, buy tickets and join a dedicated attendee forum for every event.',
        site: '@lynkxapp',
        creator: '@lynkxapp',
        images: ['/og-image.png?v=2'],
    },
};

/**
 * Brand and platform homepage (`/`) introducing Lynk-X for organizers,
 * attendees and sponsors with an interactive forum preview and event browsing
 * handoff to `/events`.
 */
export default function Home() {
    return (
        <HomeLayout hideCart={false} showBack={false}>
            <SoftwareAppJsonLd />

            <div className={styles.brandPage}>
                <section className={styles.hero}>
                    <div className={styles.badge}>Event Ticketing &amp; Attendee Forums</div>
                    <h1 className={styles.title}>
                        Every event deserves a forum.
                    </h1>
                    <p className={styles.subtitle}>
                        Create events, sell tickets and connect attendees in private event forums — all in the browser with no app download required.
                    </p>
                    <div className={styles.ctaRow}>
                        <Link href="/events" className={styles.btnPrimary}>
                            Browse Events
                        </Link>
                        <Link href="/dashboard/organize" className={styles.btnSecondary}>
                            Create an Event
                        </Link>
                    </div>
                </section>

                <DevicePreview />
                <p className={styles.forumSummary}>
                    Every ticket unlocks a live event forum for organizer updates, crowd chat and a shared media wall. It opens instantly in any phone or laptop browser with no app download.
                </p>

                <AudienceSwitcher />
            </div>

            <Footer />
        </HomeLayout>
    );
}
