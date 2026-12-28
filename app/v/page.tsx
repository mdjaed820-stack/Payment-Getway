import type { Metadata } from 'next';
import ReleasesChangelogClient, {
  type ReleasesFeedData,
} from '@/components/ReleasesChangelogClient';
import releasesJson from '@/src/data/releases.json';

const feed = releasesJson as ReleasesFeedData;

export const metadata: Metadata = {
  title: `${feed.project} ${feed.latest_version} — Release Notes & Changelog`,
  description: `Latest updates, improvements, and version history for ${feed.project}.`,
};

export default function ReleasesPage() {
  return <ReleasesChangelogClient feed={feed} />;
}
