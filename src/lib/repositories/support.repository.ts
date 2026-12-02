/**
 * Support repository — wraps queries against:
 *   reports.support_tickets, reports.support_ticket_messages
 *
 * Used by the public/organizer facing support dashboard.
 */

import type { DbClient, ListOptions, RepoListResult, RepoResult } from './types';
import { toError } from './types';

export interface SupportTicket {
    id: string;
    reference: string;
    user_id: string;
    assigned_to: string | null;
    full_name: string | null;
    email: string;
    subject: string;
    message: string;
    type?: 'support' | 'feedback';
    priority: 'low' | 'normal' | 'high' | 'urgent';
    status: 'new' | 'open' | 'waiting_on_user' | 'resolved' | 'closed';
    metadata: Record<string, unknown>;
    created_at: string;
    updated_at: string;
}

export interface SupportTicketMessage {
    id: string;
    ticket_id: string;
    sender_id: string | null;
    message: string;
    is_read: boolean;
    metadata: Record<string, unknown>;
    created_at: string;
}

export function createSupportRepository(client: DbClient) {
    return {
        /**
         * Create a new support ticket. Wraps `api.v1_support_tickets`.
         * `user_id` is optional — the underlying table allows a null submitter
         * for non-authenticated help requests (e.g. contact-form submissions).
         */
        async createTicket(
            data: {
                user_id?: string;
                email: string;
                full_name?: string;
                subject: string;
                message: string;
                type?: 'support' | 'feedback';
                priority?: 'low' | 'normal' | 'high' | 'urgent';
            }
        ): Promise<RepoResult<SupportTicket>> {
            const { data: ticket, error } = await client
                .schema('api')
                .from('v1_support_tickets')
                .insert(data)
                .select()
                .single();

            if (error) return { data: null, error: toError(error) };
            return { data: ticket as SupportTicket, error: null };
        },

        /**
         * Fetch a user's support tickets, newest first, paginated. Wraps `api.v1_support_tickets`.
         */
        async getUserTickets(
            userId: string,
            opts?: ListOptions
        ): Promise<RepoListResult<SupportTicket>> {
            const page = opts?.page ?? 1;
            const size = opts?.pageSize ?? 20;
            const from = (page - 1) * size;

            let query = client
                .schema('api')
                .from('v1_support_tickets')
                .select('*', { count: opts?.withCount ? 'exact' : undefined })
                .eq('user_id', userId)
                .order('created_at', { ascending: false })
                .range(from, from + size - 1);

            const { data, count, error } = await query;

            if (error) return { data: null, total: null, error: toError(error) };
            return { data: data as SupportTicket[], total: count, error: null };
        },

        /** Fetch a single support ticket by id. Wraps `api.v1_support_tickets`. */
        async getTicket(ticketId: string): Promise<RepoResult<SupportTicket>> {
            const { data, error } = await client
                .schema('api')
                .from('v1_support_tickets')
                .select('*')
                .eq('id', ticketId)
                .single();

            if (error) return { data: null, error: toError(error) };
            return { data: data as SupportTicket, error: null };
        },

        /**
         * Fetch a ticket's message thread in chronological order. Wraps `api.v1_support_ticket_messages`.
         * A message with `sender_id: null` came from the system/an automated agent, not a person.
         */
        async getTicketMessages(ticketId: string): Promise<RepoResult<SupportTicketMessage[]>> {
            const { data, error } = await client
                .schema('api')
                .from('v1_support_ticket_messages')
                .select('*')
                .eq('ticket_id', ticketId)
                .order('created_at', { ascending: true });

            if (error) return { data: null, error: toError(error) };
            return { data: data as SupportTicketMessage[], error: null };
        },

        /**
         * Post a reply to a ticket's thread. Wraps `api.v1_support_ticket_messages`.
         * Omit `senderId` for a system/automated message rather than passing an empty string.
         */
        async addMessage(
            ticketId: string,
            message: string,
            senderId?: string
        ): Promise<RepoResult<SupportTicketMessage>> {
            const { data, error } = await client
                .schema('api')
                .from('v1_support_ticket_messages')
                .insert({
                    ticket_id: ticketId,
                    message,
                    sender_id: senderId
                })
                .select()
                .single();

            if (error) return { data: null, error: toError(error) };
            return { data: data as SupportTicketMessage, error: null };
        }
    };
}
