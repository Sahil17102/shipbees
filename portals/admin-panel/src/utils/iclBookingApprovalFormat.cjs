const formatIclApprovalWeight = (storedGrams) => {
  const grams = Number(storedGrams)
  if (!Number.isFinite(grams) || grams <= 0) return 'Not provided'
  return `${(grams / 1000).toFixed(3)} kg`
}

module.exports = { formatIclApprovalWeight }
