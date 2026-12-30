import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

interface CreateUserBody {
  email?: string;
  password?: string;
  fullName?: string;
  branchId?: string | null;
  roleId?: string | null;
}

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user: caller },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr || !caller) {
      return NextResponse.json({ error: "Bạn chưa đăng nhập." }, { status: 401 });
    }

    // Kiểm tra quyền thực tế của người gọi từ DB (không tin JWT user_metadata!)
    const { data: callerProfile } = await supabase
      .from("user_profiles")
      .select("is_active, role_id, roles(code)")
      .eq("id", caller.id)
      .maybeSingle();

    if (!callerProfile?.is_active || !callerProfile.role_id) {
      return NextResponse.json(
        { error: "Tài khoản của bạn chưa được cấp quyền." },
        { status: 403 }
      );
    }

    const callerRoleRel = Array.isArray(callerProfile.roles)
      ? callerProfile.roles[0]
      : callerProfile.roles;

    let allowed = callerRoleRel?.code === "ADMIN";
    if (!allowed) {
      const { data: permCheck } = await supabase
        .from("role_permissions")
        .select("permissions!inner(code)")
        .eq("role_id", callerProfile.role_id)
        .eq("permissions.code", "system.create")
        .maybeSingle();
      allowed = Boolean(permCheck);
    }

    if (!allowed) {
      return NextResponse.json(
        { error: "Bạn không có quyền system.create để tạo tài khoản mới." },
        { status: 403 }
      );
    }

    const body = (await request.json()) as CreateUserBody;
    const email = body.email?.trim() ?? "";
    const password = body.password ?? "";
    const fullName = body.fullName?.trim() ?? "";
    const branchId = body.branchId || null;
    const roleId = body.roleId || null;

    if (!email || !password || !fullName) {
      return NextResponse.json(
        { error: "Vui lòng nhập đầy đủ Email, Mật khẩu và Họ tên." },
        { status: 400 }
      );
    }

    if (password.length < 6) {
      return NextResponse.json(
        { error: "Mật khẩu tối thiểu 6 ký tự." },
        { status: 400 }
      );
    }

    // Lookup role code server-side to store safely in app_metadata
    let roleCode = "VIEWER";
    if (roleId) {
      const { data: roleRow } = await supabase
        .from("roles")
        .select("code")
        .eq("id", roleId)
        .maybeSingle();
      if (roleRow?.code) roleCode = roleRow.code;
    }

    const admin = createSupabaseAdminClient();
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: {
        role_code: roleCode,
        branch_id: branchId,
        full_name: fullName,
      },
      user_metadata: {
        full_name: fullName,
      },
    });

    if (createErr || !created.user) {
      return NextResponse.json(
        { error: createErr?.message ?? "Không thể tạo tài khoản Auth." },
        { status: 400 }
      );
    }

    // Đảm bảo user_profiles được đồng bộ đúng role_id / branch_id / full_name
    const { error: upsertErr } = await admin.from("user_profiles").upsert(
      {
        id: created.user.id,
        email,
        full_name: fullName,
        branch_id: branchId,
        role_id: roleId,
        is_active: true,
      },
      { onConflict: "id" }
    );

    if (upsertErr) {
      return NextResponse.json(
        { error: `Tạo Auth thành công nhưng lỗi cập nhật hồ sơ: ${upsertErr.message}` },
        { status: 500 }
      );
    }

    await admin.from("audit_logs").insert({
      branch_id: branchId,
      actor_id: caller.id,
      action: "CREATE",
      entity_type: "user_profiles",
      entity_id: created.user.id,
      entity_code: email,
      new_data: { email, full_name: fullName, role_code: roleCode, branch_id: branchId },
    });

    return NextResponse.json({
      ok: true,
      user: {
        id: created.user.id,
        email,
        fullName,
        branchId,
        roleId,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Lỗi máy chủ nội bộ.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
