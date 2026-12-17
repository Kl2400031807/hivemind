// Synthetic sample data used ONLY by automated tests. The app itself starts every
// account with an empty workspace.
export function createSeed(now = new Date()) {
  const day = (offset, hour = 10, minute = 0) => {
    // Seed dates follow Asia/Kolkata, independent of the machine's time zone.
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    const d = new Date(
      `${today}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+05:30`,
    );
    d.setUTCDate(d.getUTCDate() + offset);
    return d.toISOString();
  };
  const date = (offset) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(day(offset)));
  return {
    version: 1,
    contacts: [
      {
        id: 'priya',
        name: 'Priya Sharma',
        role: 'Head of Product',
        company: 'NovaPay',
        email: 'priya@example.com',
        color: 'purple',
      },
      {
        id: 'arjun',
        name: 'Arjun Mehta',
        role: 'Engineering Lead',
        company: 'Stackline',
        email: 'arjun@example.com',
        color: 'blue',
      },
      {
        id: 'sarah',
        name: 'Sarah Chen',
        role: 'Founder & CEO',
        company: 'Bloom Studio',
        email: 'sarah@example.com',
        color: 'peach',
      },
      {
        id: 'rohan',
        name: 'Rohan Reddy',
        role: 'Partnerships Lead',
        company: 'Orbit Labs',
        email: 'rohan@example.com',
        color: 'green',
      },
    ],
    meetings: [
      {
        id: 'nova-review',
        contactId: 'priya',
        title: 'NovaPay · Partnership review',
        date: day(0, 10, 30),
        duration: 30,
        location: 'Google Meet',
        objective: 'Align on the pilot scope, resolve pricing concerns, and agree on next steps.',
        status: 'scheduled',
      },
      {
        id: 'stack-sync',
        contactId: 'arjun',
        title: 'Stackline · Technical sync',
        date: day(0, 14),
        duration: 45,
        location: 'Google Meet',
        objective: 'Review the integration plan and confirm the sandbox rollout.',
        status: 'scheduled',
      },
      {
        id: 'bloom-discovery',
        contactId: 'sarah',
        title: 'Bloom Studio · Discovery call',
        date: day(0, 16, 30),
        duration: 30,
        location: 'Zoom',
        objective: 'Explore the onboarding workflow and understand the team’s needs.',
        status: 'scheduled',
      },
      {
        id: 'orbit-planning',
        contactId: 'rohan',
        title: 'Orbit Labs · Pilot planning',
        date: day(1, 11),
        duration: 30,
        location: 'In person',
        objective: 'Confirm pilot success metrics and ownership.',
        status: 'scheduled',
      },
    ],
    notes: [
      {
        id: 'note-nova-1',
        contactId: 'priya',
        title: 'First conversation',
        date: day(-21),
        content:
          'Priya leads product at NovaPay. Their onboarding flow loses customers during KYC. The team wants a pilot for 500 users before committing to a wider rollout. Priya prefers a short agenda and clear numbers over long slide decks.',
        kind: 'meeting',
      },
      {
        id: 'note-nova-2',
        contactId: 'priya',
        title: 'Pilot scope & pricing',
        date: day(-12),
        content:
          'Priya said the proposed ₹2.4 lakh pilot is above their ₹2 lakh budget. We discussed reducing the initial pilot to 300 users. A data residency requirement means all pilot data must stay in India. No final scope or price was agreed.',
        kind: 'meeting',
      },
      {
        id: 'note-nova-3',
        contactId: 'priya',
        title: 'Follow-up on the proposal',
        date: day(-5),
        content:
          'Priya asked for a revised pricing breakdown before the partnership review. I promised to send the revised proposal and the India data residency document. Priya wants to see time-to-onboard as the primary success metric. Her finance lead will need to approve the final budget.',
        kind: 'meeting',
      },
      {
        id: 'note-stack-1',
        contactId: 'arjun',
        title: 'Integration discovery',
        date: day(-14),
        content:
          'Arjun’s team uses Node.js and PostgreSQL. They need webhook retries and idempotency. Arjun prefers technical walkthroughs with concrete API examples. The sandbox must be isolated from production.',
        kind: 'meeting',
      },
      {
        id: 'note-stack-2',
        contactId: 'arjun',
        title: 'Architecture review',
        date: day(-4),
        content:
          'We agreed to use signed webhooks and exponential backoff. Arjun will share the staging endpoints. I promised to share the API integration guide before the technical sync. A load test with 100 requests per second is still open.',
        kind: 'meeting',
      },
      {
        id: 'note-bloom-1',
        contactId: 'sarah',
        title: 'Intro from the community meetup',
        date: day(-7),
        content:
          'Sarah is building a design subscription business for startups. Her six-person team manually onboards each customer. She is exploring automation but wants to preserve a personal touch. She prefers a visual walkthrough to a technical presentation.',
        kind: 'meeting',
      },
      {
        id: 'note-orbit-1',
        contactId: 'rohan',
        title: 'Partnership introduction',
        date: day(-9),
        content:
          'Rohan wants to run a four-week pilot with two partner teams. Success means reducing manual handoffs by 30 percent. The pilot needs a named owner on each side. Rohan asked for a one-page success metrics document.',
        kind: 'meeting',
      },
    ],
    actions: [
      {
        id: 'action-proposal',
        contactId: 'priya',
        noteId: 'note-nova-3',
        title: 'Send the revised pricing proposal',
        owner: 'You',
        due: date(-2),
        status: 'open',
      },
      {
        id: 'action-residency',
        contactId: 'priya',
        noteId: 'note-nova-3',
        title: 'Share the India data residency document',
        owner: 'You',
        due: date(0),
        status: 'open',
      },
      {
        id: 'action-api',
        contactId: 'arjun',
        noteId: 'note-stack-2',
        title: 'Share the API integration guide',
        owner: 'You',
        due: date(0),
        status: 'open',
      },
      {
        id: 'action-metrics',
        contactId: 'rohan',
        noteId: 'note-orbit-1',
        title: 'Draft the pilot success metrics',
        owner: 'You',
        due: date(1),
        status: 'open',
      },
    ],
    preferences: {
      name: 'Akshay',
      style: 'concise',
      focus: 'relationships',
      instructions:
        'Start with outstanding commitments. Keep the brief practical and easy to scan.',
    },
    feedback: [],
    briefs: [],
    sync: {},
    createdAt: now.toISOString(),
  };
}
