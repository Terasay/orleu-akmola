const known=['capacity_conflict','group_in_use','invalidPhone','invalidPayment','invalidInvite','invalidPeriod','cohorts_one_waitlist','group_full','duplicate_reference',
  'invalid_reference','not_pending','duplicateVariants','duplicateSlug','photoInvalid','corporateOnly','email_taken','profile_unavailable','invite_failed','mail_failed','own_account','passwordError']
// Turns an error of the database, a server function or a form into a key of the translated message.
export function failureKey(error:unknown,linked='inUse'){
  const message=error instanceof Error?error.message:''
  if(/_slug_key/.test(message)) return 'duplicateSlug'
  if(message.includes('official_payment_url')) return 'invalidPayment'
  return known.find(code=>message.includes(code))??(/foreign key|inUse/.test(message)?linked:'error')
}
