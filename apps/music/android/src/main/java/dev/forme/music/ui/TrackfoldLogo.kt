package dev.forme.music.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import dev.forme.music.R

@Composable
fun TrackfoldLogo() {
    Image(
        painter = painterResource(R.drawable.trackfold_logo),
        contentDescription = stringResource(R.string.app_name),
        modifier = Modifier.size(width = 104.dp, height = 26.dp),
    )
}
