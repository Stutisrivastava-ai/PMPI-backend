const { EmailClient } = require('@azure/communication-email');
const { EMAIL_STATUS, ERROR_MESSAGES, EMAIL_SUBJECTS } = require('../constants');
const { get_user_onboard_mail, get_forgot_password_mail } = require('./emailTemplates');
const Logger = require('../../../Logger');
const logger = Logger.getInstance('emailService');

// Initialize the Email Client globally
const emailClient = new EmailClient(process.env.ACS_EMAIL_CONNECTION_STRING);

/**
 * Common function to send emails using Azure Communication Services.
 * @param {string} senderAddress - Sender email address.
 * @param {string} recipientAddress - Recipient email address.
 * @param {string} subject - Email subject.
 * @param {string} htmlContent - HTML content of the email.
 * @param {string} recipientDisplayName - Display name of the recipient (optional).
 * @param {Array} [attachments] - Array of attachment objects (optional).
 * @param {Array} [ccEmails] - Array of CC email addresses (optional).
 * @returns {Promise<void>}
 */
const sendEmail = async (senderAddress, recipientAddress, subject, htmlContent, attachments = [], ccEmails = []) => {
	try {
		const emailMessage = {
			senderAddress,
			content: {
				subject,
				html: htmlContent,
			},
			recipients: {
				to: [
					{ address: recipientAddress },
				],
				...(ccEmails?.length > 0 && { cc: ccEmails.map(email => ({ address: email })) })
			},
			attachments: attachments.length > 0 ? attachments : undefined,
		};
		const poller = await emailClient.beginSend(emailMessage);
		const response = await poller.pollUntilDone();
		if (response.status === EMAIL_STATUS.SUCCESS) {
			logger.info(`emailService.js: sendEmail(): Email sent successfully to ${recipientAddress}`, response);
		} else {
			logger.error(`emailService.js: sendEmail(): Error sending email to ${recipientAddress}:`, response.error);
			throw new Error(ERROR_MESSAGES.EMAIL_SEND_FAILED_DETAILED(response.error.message));
		}
	} catch (error) {
		logger.error(`emailService.js: sendEmail() error occurred while sending email to ${recipientAddress}:`, error);
		throw error;
	}
};

const sendWelcomeEmail = async (destinationAddress, templateDetails) => {
	const subject = EMAIL_SUBJECTS.WELCOME;
	const htmlContent = get_user_onboard_mail(templateDetails);
	await sendEmail(process.env.ACS_SENDER_EMAIL, destinationAddress, subject, htmlContent);
};

const sendForgotPasswordEmail = async (destinationAddress, templateDetails) => {
	const subject = EMAIL_SUBJECTS.FORGOT_PASSWORD;
	const htmlContent = get_forgot_password_mail(templateDetails);
	await sendEmail(process.env.ACS_SENDER_EMAIL, destinationAddress, subject, htmlContent);
};

module.exports = { sendEmail, sendWelcomeEmail, sendForgotPasswordEmail };