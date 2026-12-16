#!/usr/bin/perl -p
# Link bare UMT update IDs (4-6 digits) to their editUpdate page.
# Usage: perl link-update-ids.pl < in > out
# - Skips IDs that are already linked ([20193](...)), inside URLs (updateId=, /123/), issue refs
#   (#19866), longer numbers (comment IDs) and dotted versions (9.32.147.181).
# - "Applied updates:" grep lines are never touched: they are posted verbatim.
# - With LINK_U2_ONLY=1 only "U2:" lines are touched (used for the issue description).
BEGIN { $u = 'https://umt.wso2.com/update?updateId=%s&type=editUpdate' }
sub linkify { my $s = shift; $s =~ s{(?<![\[=\d/#.\w-])(\d{4,6})(?![\]\d.\w])}{sprintf("[%s]($u)", $1, $1)}ge; $s }
if ($ENV{LINK_U2_ONLY}) { $_ = linkify($_) if /^\s*U2\s*:/i; }
elsif (/Applied updates:/) { }
else { $_ = linkify($_); }
