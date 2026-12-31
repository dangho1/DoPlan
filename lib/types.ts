import type { Departure } from './chat/departures'
import type { Tables, TablesInsert, TablesUpdate } from '../database.types'

export type Child = Tables<'children'>
export type ChildInsert = TablesInsert<'children'>
export type ChildUpdate = TablesUpdate<'children'>

/** `child_id` is one from `lib/sharedCosts.ts` when it is not about a child. */
export type Expense = Omit<Tables<'expenses'>, 'child_id'> & { child_id: string }
export type ExpenseInsert = Omit<TablesInsert<'expenses'>, 'child_id'> & { child_id: string }
export type ExpenseUpdate = TablesUpdate<'expenses'>

export type RecurringActivity = Tables<'recurring_activities'>
export type RecurringActivityInsert = TablesInsert<'recurring_activities'>
export type RecurringActivityUpdate = TablesUpdate<'recurring_activities'>

export type Contact = Tables<'contacts'>
export type ContactInsert = TablesInsert<'contacts'>
export type ContactUpdate = TablesUpdate<'contacts'>

export type Message = Tables<'messages'>
export type MessageInsert = TablesInsert<'messages'>

export type UserProfile = Tables<'user_profiles'>
export type UserProfileUpdate = TablesUpdate<'user_profiles'>

export type Friendship = Tables<'friendships'>
export type UserChild = Tables<'user_children'>
export type CustodySchedule = Tables<'custody_schedules'>
export type CalendarEvent = Tables<'calendar_events'>
export type Conversation = Tables<'conversations'>
export type ConversationInsert = TablesInsert<'conversations'>
export type ConversationParticipant = Tables<'conversation_participants'>

export type ConversationMember = {
  user_id: string
  display_name: string
  username: string | null
  avatar_url: string | null
}

export type ConversationDetails = Conversation & {
  members: ConversationMember[]
  /** When this user left a two-person chat; older messages stay hidden. */
  cleared_at?: string | null
}

// View types
export type FriendshipWithProfile = Tables<'friendships_with_profiles'>
export type ConversationListItem = Tables<'conversation_list'>

// Composed types derived from joined queries
export type ConversationWithDetails = {
  conversation_id: string
  avatar_path?: string | null
  theme?: string | null
  title: string | null
  created_by: string
  participant_ids: string[]
  created_at: string | null
  last_message_id: string | null
  last_message: string | null
  last_message_deleted?: boolean
  last_message_sender_id: string | null
  last_message_time: string | null
  last_message_read: boolean | null
  /** The latest person to leave, when nothing has been written since. */
  last_departure?: Departure | null
  participant_count: number | null
  other_participant_name?: string
  other_participant_avatar?: string | null
  other_participant_id?: string
  unread_count?: number
}

export type FriendWithMessages = {
  /** Null for somebody who only shares a child, and was never asked. */
  friendship_id: string | null
  /** Shares a child, and is there for as long as they do. */
  is_family: boolean
  user_id: string
  display_name: string
  first_name?: string | null
  username: string | null
  avatar_url: string | null
  status: string
  created_at: string | null
  unread_count: number
  last_message: string | null
  last_message_time: string | null
}

export type FriendRequest = {
  friendship_id: string
  user_id: string
  display_name: string
  username: string | null
  avatar_url: string | null
  created_at: string | null
}

export type UserSearchResult = {
  user_id: string
  display_name: string
  username: string | null
  avatar_url: string | null
}
