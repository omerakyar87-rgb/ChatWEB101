import { createClient } from '@/lib/supabase/server'
import { createClient as createAdminClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient()

    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Get conversations where user is a member
    const { data: conversations, error } = await supabase
      .from('conversation_members')
      .select(
        `
        conversation_id,
        conversations(
          id,
          name,
          avatar_url,
          is_group,
          created_at,
          created_by
        )
      `
      )
      .eq('user_id', user.id)
      .order('joined_at', { ascending: false })

    if (error) throw error

    return NextResponse.json(conversations)
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to fetch conversations' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    const body = await request.json()

    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { name, description, isGroup, memberIds = [] } = body
    const isGroupConversation = Boolean(isGroup)

    if (isGroupConversation && !name) {
      return NextResponse.json(
        { error: 'name is required' },
        { status: 400 }
      )
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

    if (!supabaseUrl || !serviceRoleKey) {
      return NextResponse.json(
        {
          error:
            'Server yapılandırması eksik: SUPABASE_SERVICE_ROLE_KEY tanımlanmalı',
        },
        { status: 500 }
      )
    }

    // Use service role for write operations to avoid RLS recursion issues.
    const admin = createAdminClient(supabaseUrl, serviceRoleKey)

    // Reuse an existing direct conversation between same 2 users.
    if (!isGroupConversation && memberIds.length === 1) {
      const targetUserId = memberIds[0]
      const { data: userMemberships, error: myMembershipError } = await admin
        .from('conversation_members')
        .select('conversation_id')
        .eq('user_id', user.id)

      if (myMembershipError) throw myMembershipError

      const { data: targetMemberships, error: targetMembershipError } =
        await admin
          .from('conversation_members')
          .select('conversation_id')
          .eq('user_id', targetUserId)

      if (targetMembershipError) throw targetMembershipError

      const userConversationIds = new Set(
        (userMemberships || []).map((m: any) => m.conversation_id)
      )
      const sharedConversationIds = (targetMemberships || [])
        .map((m: any) => m.conversation_id)
        .filter((id: string) => userConversationIds.has(id))

      if (sharedConversationIds.length > 0) {
        const { data: existingConversation, error: existingConversationError } =
          await admin
            .from('conversations')
            .select('*')
            .in('id', sharedConversationIds)
            .eq('is_group', false)
            .limit(1)
            .maybeSingle()

        if (existingConversationError) throw existingConversationError
        if (existingConversation) {
          return NextResponse.json(existingConversation, { status: 200 })
        }
      }
    }

    // Create conversation
    const { data: conversation, error: convError } = await admin
      .from('conversations')
      .insert({
        name: name || null,
        description,
        is_group: isGroupConversation || memberIds.length > 1,
        created_by: user.id,
      })
      .select()
      .single()

    if (convError) throw convError

    // Add creator as member
    const { error: creatorMemberError } = await admin
      .from('conversation_members')
      .insert({
      conversation_id: conversation.id,
      user_id: user.id,
      role: 'admin',
    })
    if (creatorMemberError) throw creatorMemberError

    // Add other members if provided
    if (memberIds.length > 0) {
      const { error: memberInsertError } = await admin
        .from('conversation_members')
        .insert(
        memberIds.map((userId: string) => ({
          conversation_id: conversation.id,
          user_id: userId,
          role: 'member',
        }))
      )
      if (memberInsertError) throw memberInsertError
    }

    return NextResponse.json(conversation, { status: 201 })
  } catch (error: any) {
    const details =
      error?.message ||
      error?.details ||
      error?.hint ||
      'Failed to create conversation'
    return NextResponse.json(
      { error: details },
      { status: 500 }
    )
  }
}
