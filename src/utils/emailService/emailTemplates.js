module.exports = {
	get_user_onboard_mail: (templateDetails) => {
		return `<!DOCTYPE html>
                <html lang="en">
                <head>
                    <meta charset="UTF-8" />
                    <meta name="viewport" content="width=device-width, initial-scale=1" />
                    <title>Welcome to PMPI</title>
                </head>
                <body style="margin:0; padding:40px 0; background:#f8fafc; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
                    <div style="max-width:600px; margin:0 auto; background:#fff; border-radius:16px; overflow:hidden; box-shadow:0 8px 32px rgba(44,62,80,0.1);">

                        <!-- HEADER -->
                        <div style="text-align:center; padding-top:32px;">
                        <div style="font-size:40px; margin-bottom:14px;">📊</div>
                        <div style="font-size:32px; font-weight:700; color:#282d38; margin-bottom:8px; letter-spacing:1px;">PMPI</div>
                        </div>

                        <!-- MAIN CONTENT -->
                        <div style="padding:35px 35px 0px 35px; text-align:center;">
                        <div style="font-size:28px; font-weight:700; color:#282d38; margin-bottom:12px;">
                            Welcome aboard, ${templateDetails.userName}! 🎉
                        </div>
                        <div style="font-size:16px; color:#282d38; line-height:1.5; margin-bottom:26px;">
                            You’ve been invited by <strong>${templateDetails.inviterName}</strong> to join <strong>PMPI</strong>, your new workspace for intelligent project management and collaboration.
                        </div>
                        <div style="font-size:16px; color:#282d38; font-weight:500; margin-bottom:16px;">
                            Excited to have you with us! Get started by setting your password using the button below:
                        </div>
                        <a href="${templateDetails.resetLink}"
                            style="display:inline-block; background:#6c57d5; color:#fff; text-decoration:none; padding:18px 0px; width:85%; max-width:340px; border-radius:12px; font-weight:700; font-size:18px; margin-bottom:28px; box-shadow:0 4px 12px rgba(108,87,213,0.20); text-align:center;">
                            Secure Your Account Now
                        </a>
                        </div>

                        <!-- SECURITY NOTICE + LINK SECTION -->
                        <div style="padding:0 35px 0 35px;">
                        <div style="background:#eef6ff; border-left:4px solid #6c57d5; border-radius:8px; padding:16px 22px; margin-bottom:20px;">
                            <span style="font-size:20px; vertical-align:middle; margin-right:6px;">🔒</span>
                            <span style="font-weight:700; font-size:17px; color:#282d38;">Security Notice</span>
                            <div style="margin-top:6px; font-size:15px; color:#282d38;">
                            For security reasons, please change your password immediately after logging in. This link will expire in 1 hour.
                            </div>
                        </div>
                        </div>

                        <!-- LOGIN INSTRUCTION -->
                        <div style="padding:0 35px; text-align:center; margin-top:10px; margin-bottom:20px; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
                        <div style="font-size:16px; color:#282d38; line-height:1.5; font-weight:normal; max-width:500px; margin:0 auto;">
                            If the above link has expired, you can reset your password anytime by visiting the 
                            <a href="${process.env.PMPI_LOGIN_URL}" 
                            style="color:#6c57d5; font-weight:500; text-decoration:underline;">
                            Login Page
                            </a>  and clicking on <strong>“Forgot Password?”</strong>.
                        </div>
                        </div>

                        <!-- FOOTER -->
                        <div style="background:none; border-top:none; padding:36px 35px 24px 35px; text-align:center;">
                        <div style="font-size:16px; font-weight:700; color:#282d38; margin-bottom:12px;">
                            Thank you for choosing PMPI!
                        </div>
                        <div style="font-size:14px; color:#282d38; margin-bottom:8px;">
                            This email was sent from PMPI. If you have any questions, please <a href="mailto:${process.env.PMPI_SUPPORT_EMAIL || 'support@pmpi.app'}" style="color:#6c57d5; text-decoration:underline; font-weight:500;">contact our support team</a>.
                        </div>
                        <div style="font-size:13px; color:#a1a1aa; margin-bottom:4px;">
                            © 2025 PMPI. All rights reserved.
                        </div>
                        </div>
                    </div>
                </body>
            </html>`;
	},

	get_forgot_password_mail: (templateDetails) => {
		return `<!DOCTYPE html>
                <html lang="en">
                <head>
                    <meta charset="UTF-8" />
                    <meta name="viewport" content="width=device-width, initial-scale=1" />
                    <title>Reset Your Password - PMPI</title>
                </head>
                <body style="margin:0; padding:40px 0; background:#f8fafc; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
                    <div style="max-width:600px; margin:0 auto; background:#fff; border-radius:16px; overflow:hidden; box-shadow:0 8px 32px rgba(44,62,80,0.1);">

                        <!-- HEADER -->
                        <div style="text-align:center; padding-top:32px;">
                        <div style="font-size:40px; margin-bottom:14px;">🔐</div>
                        <div style="font-size:32px; font-weight:700; color:#282d38; margin-bottom:8px; letter-spacing:1px;">
                            PMPI
                        </div>
                        </div>

                        <!-- MAIN CONTENT -->
                        <div style="padding:35px 35px 0 35px; text-align:center;">
                        <div style="font-size:28px; font-weight:700; color:#282d38; margin-bottom:20px;">
                            Hello ${templateDetails.userName},
                        </div>
                        <div style="font-size:16px; color:#282d38; line-height:1.6; margin-bottom:30px;">
                            We received a request to reset the password for your PMPI account. No worries — it happens!
                        </div>
                        <div style="font-size:16px; color:#282d38; line-height:1.6; margin-bottom:30px;">
                            To proceed, click the button below. You’ll be able to set a new password right away. For your security, this link will expire in 1 hour.
                        </div>
                        <a href="${templateDetails.resetLink}" 
                            style="display:inline-block; background:#6c57d5; color:#fff; text-decoration:none; padding:18px 32px; border-radius:12px; font-weight:700; font-size:18px; letter-spacing:0.5px; box-shadow:0 4px 12px rgba(108,87,213,0.20); margin-bottom:28px; text-align:center;">
                            Click here to change your password
                        </a>
                        <div style="background:#fff3cd; border-left:4px solid #ffc107; padding:20px; border-radius:8px; margin-bottom:20px; text-align:left;">
                            <strong style="color:#856404; font-size:16px;">⚠️ Important</strong>
                            <div style="color:#856404; font-size:14px; line-height:1.5; margin-top:5px;">
                            If you didn’t request a password reset, please ignore this message. Your account will remain secure and unchanged.
                            </div>
                        </div>
                        </div>

                        <!-- FOOTER -->
                        <div style="background:none; border-top:none; padding:36px 35px 24px 35px; text-align:center;">
                        <div style="font-size:16px; font-weight:700; color:#282d38; margin-bottom:12px;">
                            Thank you for choosing PMPI!
                        </div>
                        <div style="font-size:14px; color:#282d38; margin-bottom:8px;">
                            This email was sent from PMPI. If you have any questions, please <a href="mailto:${process.env.PMPI_SUPPORT_EMAIL || 'support@pmpi.app'}" style="color:#6c57d5; text-decoration:underline; font-weight:500;">contact our support team</a>.
                        </div>
                        <div style="font-size:13px; color:#a1a1aa; margin-bottom:4px;">
                            © 2025 PMPI. All rights reserved.
                        </div>
                        </div>

                    </div>
                </body>
        </html>`;
	},
};