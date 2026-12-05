/**
 * Messages (KAZI-1603; kazispace-ui `docs/patterns/messages.md`, Data). The client contract (2.1.0) does not
 * describe these response bodies yet; the fields here are the ones the spec's Data section lists.
 */
export interface MessagesSummary {
  system: { unread: number };
  feedback: { unread: number };
  community: { unread: number; hot_new: boolean };
  /** The three counts added up: the navigation item's dot. */
  total_unread: number;
}

/** The kind of the spec's table: the server's `category` field. An app does not branch on `kind`. */
export type SystemMessageCategory = 'learning' | 'reward' | 'activity' | 'announcement' | 'security' | 'account';

export interface SystemMessage {
  /** A whole number: the server's ids are integers, in its answers, in `ids` and in the path. */
  id: number;
  /** A value this app does not know is drawn as an announcement. */
  category: SystemMessageCategory | (string & {});
  title: string;
  body: string | null;
  /** An app path, or null. Only the paths in `systemMessageDestination` are destinations. */
  link: string | null;
  read: boolean;
  deletable: boolean;
  created_at: string;
}

/** The four switches in Me (messages.md, Notification settings in Me). All on for a new user. */
export interface NotificationSettings {
  learning: boolean;
  reward: boolean;
  activity: boolean;
  /** Shown on whatever the server returns, and never sent by an app. */
  security: boolean;
}
/** The switches a user can change. */
export type NotificationSwitch = 'learning' | 'reward' | 'activity';

export interface SystemMessagePage {
  items: SystemMessage[];
  /** Sent back as `before` for the next page; null on the last one. */
  next_before: number | null;
}

/** Feedback (messages.md, Feedback in full). The server's field for the kind is `category`. */
export type FeedbackCategory = 'bug' | 'suggestion' | 'question' | 'experience' | 'course_ai' | 'other';
export type FeedbackStatus = 'open' | 'in_progress' | 'replied' | 'closed';

export interface FaqItem {
  id: number;
  category: FeedbackCategory | (string & {});
  question: string;
  answer: string;
}

/** One feedback, as a row of My feedback. `closed_by` is not used by an app. */
export interface FeedbackTicket {
  id: number;
  category: FeedbackCategory | (string & {});
  /** A value this app does not know is shown raw, with the look of Waiting, and the conversation is read-only. */
  status: FeedbackStatus | (string & {});
  /** The first 80 characters of what the user wrote. */
  subject: string;
  /** Staff replied and the user has not opened it. */
  unread: boolean;
  created_at: string;
  last_message_at: string;
  closed_at: string | null;
}

export interface FeedbackAttachment {
  /** A file id: text, unlike the ids of messages and feedback. */
  id: string;
  mime_type: string | null;
  /** Null when the image is gone. Stops working 15 minutes after the conversation was loaded. */
  url: string | null;
}

/** `staff_name` is not used by an app. */
export interface FeedbackMessage {
  id: number;
  sender: 'user' | 'staff' | (string & {});
  text: string;
  attachments: FeedbackAttachment[];
  created_at: string;
}

/** A conversation: the row's fields and its messages, oldest first. */
export interface FeedbackThread extends FeedbackTicket {
  messages: FeedbackMessage[];
}

export interface FeedbackPage {
  items: FeedbackTicket[];
  next_before: number | null;
}

// ── Community (messages.md, Community in full) ──────────────────────────────

/** A reminder of Replies and notices: the same fields as a system message. */
export type CommunityReminder = SystemMessage;
export type CommunityReminderPage = SystemMessagePage;

export type GroupKind = 'university' | 'city';

/** Who the user is in Community. An app shows what these say and works nothing out from the user's age. */
export interface CommunityProfile {
  /** The community name, or null before the user has chosen one. */
  nickname: string | null;
  /** Read in one place only: whether to offer Ask for a new group (`adult`). */
  age_band: 'adult' | '14_17' | 'under_14' | null;
  /** The kinds of post the user may write. */
  post_kinds: string[];
  can_post: boolean;
  muted_until: string | null;
}

export interface CommunityGroup {
  id: number;
  kind: GroupKind | (string & {});
  name: string;
  name_en: string | null;
  country: string | null;
  region: string | null;
  intro: string | null;
  /** The group's rules. Left out of the screen when empty. */
  announcement: string | null;
  join_mode: 'open' | 'review' | (string & {});
  member_count: number;
  /** `active`: a member. `pending`: asked to join and waiting. Null: neither (a removed user included). */
  membership: 'active' | 'pending' | null;
}

export interface CommunityGroupPage {
  items: CommunityGroup[];
  next_before: number | null;
}

/** A request for a new group that waits or was not approved. An approved one is simply one of the user's groups. */
export interface CommunityGroupRequest {
  id: number;
  kind: GroupKind | (string & {});
  name: string;
  status: 'pending' | 'rejected' | (string & {});
  created_at: string;
}

export interface CommunityAuthor {
  nickname: string;
  is_me: boolean;
  /** The account that wrote this is gone; what it wrote stays. */
  deleted: boolean;
}

export type PostKind = 'question' | 'share' | 'checkin' | 'buddy';

export interface CommunityPost {
  id: number;
  group_id: number;
  kind: PostKind | (string & {});
  text: string;
  /** Other than `visible`: shown to its author only, with a line under it. */
  status: 'visible' | 'pending' | 'rejected' | 'hidden' | (string & {});
  author: CommunityAuthor;
  images: FeedbackAttachment[];
  audio: FeedbackAttachment | null;
  like_count: number;
  comment_count: number;
  /** Popular: the server decides it; an app does not count. */
  hot: boolean;
  liked: boolean;
  favorited: boolean;
  created_at: string;
}

export interface CommunityPostPage {
  items: CommunityPost[];
  next_before: number | null;
}

export interface CommunityComment {
  id: number;
  text: string;
  status: CommunityPost['status'];
  author: CommunityAuthor;
  /** The comment answered, or null: also null when it is one this user cannot see. */
  reply_to: { id: number; nickname: string } | null;
  created_at: string;
}

/** A post in full: its fields and its comments, oldest first. */
export interface CommunityPostThread extends CommunityPost {
  comments: CommunityComment[];
}
