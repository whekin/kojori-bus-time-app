import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import {StyleSheet,Text,View} from 'react-native';
import {alpha,Fonts} from '@/constants/theme';
import {useAppColors} from '@/hooks/use-app-colors';
import {useI18n} from '@/hooks/use-i18n';
import {transitTime} from '@/transit/model';
import {minutesEarly,type PassedEarlyCard as Card} from '@/transit/passed-early';

/** A timetable slot whose bus is already gone. Shown at the top of the next
 * card (`inline`) or on its own when no departure card follows (`card`). */
export function PassedEarlyNotice({card,variant='inline'}:{card:Card;variant?:'inline'|'card'}) {
 const colors=useAppColors(),{t}=useI18n();
 const from=transitTime(card.passedFrom),to=transitTime(card.passedTo),scheduled=transitTime(card.scheduledAt),route=card.boarding.route.shortName;
 const early=minutesEarly(card);
 return <View testID="passed-early-card" accessible accessibilityRole="alert" accessibilityLabel={t('passedEarlyA11y',{route,from,to,scheduled})}
  style={[styles.notice,variant==='card'&&styles.standalone,{backgroundColor:alpha(colors.warning,'14'),borderColor:alpha(colors.warning,'4D')}]}>
  <View style={[styles.icon,{backgroundColor:alpha(colors.warning,'26')}]}>
   <MaterialCommunityIcons name="bus-clock" size={16} color={colors.warning}/>
  </View>
  <View style={styles.copy}>
   <Text style={[styles.title,{color:colors.text}]} numberOfLines={2}>{t('homePassedTitle',{route,time:scheduled})}</Text>
   <View style={styles.detailRow}>
    <Text style={[styles.detail,{color:colors.textDim}]} numberOfLines={1}>{t('passedEarlyInterval',{from,to})}</Text>
    {early>=1?<View style={[styles.chip,{borderColor:alpha(colors.warning,'66')}]}>
     <Text style={[styles.chipText,{color:colors.warning}]}>{t('homeDriftEarly',{minutes:early})}</Text>
    </View>:null}
   </View>
   {card.timetableSource==='weekly'?<Text style={[styles.detail,{color:colors.textDim}]}>{t('passedEarlyWeeklySchedule',{time:scheduled})}</Text>:null}
  </View>
 </View>;
}

const styles=StyleSheet.create({
 notice:{flexDirection:'row',alignItems:'flex-start',gap:10,borderWidth:1,borderRadius:14,padding:10},
 standalone:{marginBottom:12},
 icon:{width:28,height:28,borderRadius:14,alignItems:'center',justifyContent:'center'},
 copy:{flex:1,gap:3},
 title:{fontFamily:Fonts?.sans,fontSize:14,lineHeight:18,fontWeight:'800'},
 detailRow:{flexDirection:'row',alignItems:'center',gap:6,flexWrap:'wrap'},
 detail:{fontFamily:Fonts?.sans,fontSize:12,lineHeight:16,fontWeight:'600',flexShrink:1},
 chip:{borderWidth:1,borderRadius:8,paddingHorizontal:6,paddingVertical:1},
 chipText:{fontFamily:Fonts?.mono,fontSize:11,fontWeight:'800'},
});
